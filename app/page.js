import Script from 'next/script';
import { getLibrary, getNotionBooks, getJourneys } from '../lib/notion';
import HeroLine from '../components/HeroLine';
import SiteQuote from '../components/SiteQuote';
import ReaderPanel from '../components/ReaderPanel';
import { copy } from '../data/copy';
import threadQuestions from '../data/thread-questions.json';
import siteData from '../data/site.json';

export const revalidate = 3600;

export const metadata = {
  title: 'Mohammad Khan',
  description: 'Engineer and writer. I\'m curious how things work, and why they go wrong.',
  openGraph: {
    title: 'I write stories to think through hard questions.',
    description: 'Engineer and writer. I\'m curious how things work, and why they go wrong.',
  },
};

// ── URLs (fill in) ────────────────────────────────────────────
const LINKEDIN_URL = 'https://www.linkedin.com/in/mohammadukhan/';
const SUBSTACK_URL = 'https://mohammadkhan.substack.com/';


// ── Helpers ───────────────────────────────────────────────────

function normalizeTitle(t) {
  return t
    .replace(/^Week\s+[\d-]+\s*:\s*/i, '')
    .replace(/^\[(?:Essay|Short Story)\]\s*/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ── Subscribe pill ────────────────────────────────────────────

function SubscribePill({ newsletterUrl, subscribers, labelId }) {
  if (!newsletterUrl) return null;
  return (
    <div className="subscribe-pill-wrap">
      <form
        className="subscribe-pill"
        action={`${newsletterUrl}/api/v1/free?nojs=true`}
        method="post"
        target="_blank"
        rel="noopener"
      >
        <input type="hidden" name="first_url" value={`${newsletterUrl}/`} />
        <input type="hidden" name="source" value="subscribe-page" />
        <label htmlFor={labelId} className="sr-only">Your email address</label>
        <input
          id={labelId}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="Your email address"
          className="sub-email"
        />
        <button type="submit" className="sub-btn">
          Subscribe
          <span className="sr-only"> (opens in a new tab)</span>
        </button>
      </form>
      {subscribers != null && (
        <p className="sub-count">
          {subscribers} readers get new stories and essays by email.
        </p>
      )}
    </div>
  );
}

// ── SVG tiles for "A few ways in" ─────────────────────────────

function TrainTile() {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" className="fd-way-tile">
      <rect width="56" height="56" rx="8" fill="var(--heat-0)" />
      <rect x="10" y="19" width="36" height="2.5" rx="1" fill="var(--text)" opacity="0.7" />
      <rect x="10" y="27" width="28" height="2.5" rx="1" fill="var(--accent)" opacity="0.9" />
      <rect x="10" y="35" width="20" height="2.5" rx="1" fill="var(--text)" opacity="0.3" />
    </svg>
  );
}

function LibraryTile() {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" className="fd-way-tile">
      <rect width="56" height="56" rx="8" fill="var(--heat-0)" />
      <rect x="10" y="12" width="7"  height="34" rx="2" fill="#064f6e" />
      <rect x="20" y="18" width="6"  height="28" rx="2" fill="#ae5224" />
      <rect x="29" y="14" width="8"  height="32" rx="2" fill="#40456a" />
      <rect x="40" y="20" width="5"  height="26" rx="2" fill="var(--muted)" />
      <rect x="10" y="46" width="35" height="2"  rx="1" fill="var(--border)" />
    </svg>
  );
}

function LabTile() {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" className="fd-way-tile">
      <rect width="56" height="56" rx="8" fill="var(--heat-0)" />
      <line x1="12" y1="42" x2="30" y2="18" stroke="var(--accent)" strokeWidth="1.5" />
      <line x1="30" y1="18" x2="46" y2="34" stroke="var(--accent)" strokeWidth="1.5" />
      <line x1="12" y1="42" x2="46" y2="34" stroke="var(--accent)" strokeWidth="1.5" />
      <circle cx="12" cy="42" r="4.5" fill="var(--accent)" />
      <circle cx="30" cy="18" r="4.5" fill="#ae5224" />
      <circle cx="46" cy="34" r="4.5" fill="var(--accent)" />
    </svg>
  );
}

// ── SVG marks for Wander cards ────────────────────────────────

function StoryMark() {
  return (
    <svg width="32" height="40" viewBox="0 0 32 40" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="28" rx="2"
            fill="rgba(255,255,255,0.15)" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5"/>
      <path d="M18 2 L22 2 L22 8 Z" fill="rgba(255,255,255,0.3)"/>
      <path d="M18 2 L18 8 L22 8" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5"/>
      <line x1="6" y1="13" x2="18" y2="13" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="6" y1="18" x2="18" y2="18" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="6" y1="23" x2="13" y2="23" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

function NewsletterMark() {
  return (
    <svg width="38" height="28" viewBox="0 0 38 28" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="36" height="26" rx="2"
            fill="rgba(0,0,0,0.08)" stroke="rgba(0,0,0,0.4)" strokeWidth="1.5"/>
      <path d="M1 1 L19 16 L37 1" fill="none" stroke="rgba(0,0,0,0.4)"
            strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  );
}

function BookMark() {
  return (
    <svg width="52" height="32" viewBox="0 0 52 32" fill="none" aria-hidden="true">
      <rect x="2"  y="2" width="8"  height="26" rx="1.5" fill="rgba(255,255,255,0.3)"/>
      <rect x="13" y="6" width="6"  height="22" rx="1.5" fill="rgba(255,255,255,0.25)"/>
      <rect x="22" y="1" width="9"  height="27" rx="1.5" fill="rgba(255,255,255,0.3)"/>
      <rect x="34" y="5" width="7"  height="23" rx="1.5" fill="rgba(255,255,255,0.25)"/>
      <rect x="44" y="3" width="6"  height="25" rx="1.5" fill="rgba(255,255,255,0.2)"/>
      <line x1="0" y1="29.5" x2="52" y2="29.5" stroke="rgba(255,255,255,0.3)" strokeWidth="1"/>
    </svg>
  );
}

function WanderCard({ type, items }) {
  const item = items[0];
  const n = items.length;
  const isExt = item.url?.startsWith('http');
  const typeLabels    = { story: 'STORY', newsletter: 'NEWSLETTER', book: 'BOOK I READ' };
  const anotherLabels = { story: 'Another story', newsletter: 'Another post', book: 'Another book' };
  return (
    <div className="fd-wcard" data-card-type={type}>
      <div className={`fd-wcard-top fd-wcard-top--${type}`}>
        {type === 'story'      && <StoryMark />}
        {type === 'newsletter' && <NewsletterMark />}
        {type === 'book'       && <BookMark />}
      </div>
      <div className="fd-wcard-body">
        <span className="fd-wcard-type">{typeLabels[type]}</span>
        {item.readOnSite && item.nid ? (
          <button id={`wcard-${type}-link`} className="fd-wcard-title read-inline"
            data-nid={item.nid} data-type={type === 'newsletter' ? 'post' : 'story'}
            data-t={item.t} data-meta="" data-url={item.url || ''}>
            {item.t}
          </button>
        ) : item.url ? (
          <a id={`wcard-${type}-link`} href={item.url} className="fd-wcard-title"
             {...(isExt ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {item.t}
          </a>
        ) : (
          <span id={`wcard-${type}-link`} className="fd-wcard-title">{item.t}</span>
        )}
        {item.why && <p id={`wcard-${type}-why`} className="fd-wcard-why">{item.why}</p>}
      </div>
      <div className="fd-wcard-foot">
        <span id={`wcard-${type}-count`} className="fd-wcard-count">1 of {n}</span>
        {n > 1 && (
          <button className="fd-wcard-another" data-another={type}
                  aria-label={anotherLabels[type]} type="button">
            Another ↻
          </button>
        )}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default async function FrontDoor() {
  const [data, notionBooks, rawJourneys] = await Promise.all([
    getLibrary(),
    getNotionBooks(),
    getJourneys(),
  ]);

  const now = new Date();
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);

  // "Wander" — per-thread pools from stories, newsletter, books
  const threadPool = {};
  function _add(th, item) { (threadPool[th] = threadPool[th] || []).push(item); }

  for (const s of data.stories) {
    if (s.f === 'Anthology') continue;
    for (const th of (s.thread || []))
      _add(th, { type: 'STORY', t: s.t, url: s.url, d: s.d, why: s.why || '', nid: s.nid, readOnSite: s.readOnSite || false });
  }
  for (const p of data.posts) {
    for (const th of (p.thread || []))
      _add(th, { type: 'NEWSLETTER', t: p.t, url: p.url, d: p.d, why: p.why || '', nid: p.nid, readOnSite: p.readOnSite || false });
  }
  for (const b of notionBooks) {
    for (const th of (b.thread || []))
      _add(th, { type: 'BOOK I READ', t: b.t, url: b.url || '', d: b.d || '', why: b.why || '' });
  }

  const eligibleThreads = [];
  for (const [threadName, pool] of Object.entries(threadPool)) {
    if (!threadQuestions[threadName]) continue;
    const visitorQuestion = threadQuestions[threadName];

    // De-dupe: newsletter loses to story with the same normalized title
    const storyNorms = new Set(
      pool.filter(i => i.type === 'STORY').map(i => normalizeTitle(i.t))
    );
    const deduped = pool.filter(i =>
      i.type !== 'NEWSLETTER' || !storyNorms.has(normalizeTitle(i.t))
    );
    if (deduped.length < 3) continue;

    // Sort each type: items with 'why' first, then newest
    const byType = {};
    for (const item of deduped) (byType[item.type] = byType[item.type] || []).push(item);
    const sortItems = arr => arr.sort(
      (a, b) => (b.why ? 1 : 0) - (a.why ? 1 : 0) || (b.d > a.d ? 1 : b.d < a.d ? -1 : 0)
    );
    for (const k of Object.keys(byType)) sortItems(byType[k]);

    const stripTitle = t => t
      .replace(/^Week\s+[\d-]+\s*:\s*/i, '')
      .replace(/^\[(?:Essay|Short Story)\]\s*/i, '')
      .trim();
    const makeItems = type => (byType[type] || []).slice(0, 12).map(item => ({
      t: stripTitle(item.t), url: item.url, why: item.why, nid: item.nid, readOnSite: item.readOnSite || false,
    }));

    const story      = makeItems('STORY');
    const newsletter = makeItems('NEWSLETTER');
    const book       = makeItems('BOOK I READ');

    if (story.length + newsletter.length + book.length < 3) continue;

    eligibleThreads.push({ name: threadName, visitorQuestion, story, newsletter, book });
  }
  eligibleThreads.sort((a, b) => a.name.localeCompare(b.name));
  const tIdx = eligibleThreads.length > 0 ? dayOfYear % eligibleThreads.length : 0;
  const initialThread = eligibleThreads.length > 0 ? eligibleThreads[tIdx] : null;

  // "A few ways in" — Train chips (first 3 stories from today's Thread)
  const trainChipTitles = initialThread?.story?.slice(0, 3).map(s => s.t) ?? [];

  // "A few ways in" — Library counts sentence
  const libSentence = copy.librarySentence
    .replace('{stories}', data.stories.length)
    .replace('{posts}',   data.posts.length)
    .replace('{books}',   notionBooks.length);

  const wanderJson = JSON.stringify({ threads: eligibleThreads, initialIdx: tIdx })
    .replace(/</g, '\\u003c');

  // ── Journey enrichment ────────────────────────────────────────
  const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // nid is stored with dashes in both live data and snapshot; normalize both sides when matching
  const storyById = new Map(data.stories.map(s => [s.nid.replace(/-/g, ''), s]));
  const postById  = new Map(data.posts.map(p => [p.nid?.replace(/-/g, ''), p]));

  const enrichedJourneys = rawJourneys.map(j => {
    const norm = id => id.replace(/-/g, '');
    const resolve = (ids, type) => ids.flatMap(id => {
      const item = type === 'story' ? storyById.get(norm(id)) : postById.get(norm(id));
      return item
        ? [{ type, title: item.t, url: item.url, nid: item.nid, readOnSite: item.readOnSite || false, thread: item.thread || [], subjects: item.subjects || [] }]
        : [];
    });
    const allPieces = [...resolve(j.piecesIds, 'story'), ...resolve(j.newsletterIds, 'post')];

    const inText = (txt, pieces) => pieces.filter(p => txt.toLowerCase().includes(p.title.toLowerCase()));
    const trapPieces = inText(j.trap, allPieces);
    const keyPieces  = inText(j.key,  allPieces);
    const shownUrls  = new Set([...trapPieces, ...keyPieces].map(p => p.url));
    const remaining  = allPieces.filter(p => !shownUrls.has(p.url));

    // Extra: ≤3 library items sharing Thread/Subjects with any remaining piece
    const pieceTags = { thread: new Set(), subjects: new Set() };
    for (const p of remaining) {
      p.thread.forEach(t => pieceTags.thread.add(t));
      p.subjects.forEach(s => pieceTags.subjects.add(s));
    }
    const allPieceUrls = new Set(allPieces.map(p => p.url));
    const extra = [
      ...data.stories.map(s => ({ ...s, _type: 'story' })),
      ...data.posts.map(p => ({ ...p, _type: 'post' })),
    ]
      .filter(item => !allPieceUrls.has(item.url) &&
        (item.thread?.some(t => pieceTags.thread.has(t)) || item.subjects?.some(s => pieceTags.subjects.has(s))))
      .slice(0, 3)
      .map(item => ({ type: item._type, title: item.t, url: item.url, nid: item.nid, readOnSite: item.readOnSite || false }));

    const pickPiece = p => ({ type: p.type, title: p.title, url: p.url, nid: p.nid, readOnSite: p.readOnSite || false });
    return {
      slug:            slugify(j.name),
      question:        j.question,
      before:          j.before,
      trapName:        j.trapName,
      trap:            j.trap,
      keyName:         j.keyName,
      key:             j.key,
      after:           j.after,
      questionForYou:  j.questionForYou,
      problemText:     j.problemText     || '',
      problemQuestion: j.problemQuestion || '',
      fixText:         j.fixText         || '',
      fixQuestion:     j.fixQuestion     || '',
      trapPieces:      trapPieces.map(pickPiece),
      keyPieces:       keyPieces.map(pickPiece),
      morePieces:      [...remaining.map(pickPiece), ...extra],
    };
  });

  const jIdx = enrichedJourneys.length > 0 ? dayOfYear % enrichedJourneys.length : 0;
  const initialJourney = enrichedJourneys[jIdx] ?? null;
  const journeyJson = JSON.stringify({ journeys: enrichedJourneys, initialIdx: jIdx })
    .replace(/</g, '\\u003c');

  return (
    <>
      {/* ── Welcome overlay ── */}
      {siteData.subscribers != null && (
        <div id="welcome-overlay" className="welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-h1">
          {/* Top bar: label left, subscribe pill right */}
          <div className="welcome-bar">
            <p className="welcome-label">Mohammad Khan · Library</p>
            <div className="welcome-bar-right">
              <button type="button" className="welcome-sub-trigger" aria-expanded="false" aria-controls="welcome-sub-panel">
                Subscribe
              </button>
              <div id="welcome-sub-panel" className="welcome-sub-panel" hidden>
                <p className="welcome-sub-count">
                  {siteData.subscribers} readers get new stories and essays by email.
                </p>
                <form
                  className="subscribe-pill"
                  action={`${siteData.newsletterUrl}/api/v1/free?nojs=true`}
                  method="post"
                  target="_blank"
                  rel="noopener"
                >
                  <input type="hidden" name="first_url" value={`${siteData.newsletterUrl}/`} />
                  <input type="hidden" name="source" value="subscribe-page" />
                  <label htmlFor="sub-email-overlay" className="sr-only">Your email address</label>
                  <input
                    id="sub-email-overlay"
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                    placeholder="Your email address"
                    className="sub-email"
                  />
                  <button type="submit" className="sub-btn">
                    Subscribe<span className="sr-only"> (opens in a new tab)</span>
                  </button>
                </form>
                <button type="button" className="welcome-sub-close" aria-label="Close">✕</button>
              </div>
            </div>
          </div>
          {/* Body: scrollable, centres when it fits */}
          <div className="welcome-inner">
            <div className="welcome-text">
              <p className="welcome-eyebrow">{copy.welcome.eyebrow}</p>
              <HeroLine id="welcome-h1" className="welcome-h1" />
              <p className="welcome-body">{copy.welcome.body}</p>
              <p className="welcome-signoff">{copy.welcome.signoffText}<em>{copy.welcome.signoffName}</em></p>
              <div className="welcome-cta-row">
                <button id="welcome-start" type="button" className="welcome-btn-cta">{copy.startWandering}</button>
              </div>
              <nav className="welcome-nav-row" aria-label="Or go straight to">
                <span className="welcome-nav-label">Or go straight to:</span>
                <a href="/library" className="welcome-nav-link">Library</a>
                <span className="welcome-nav-dot" aria-hidden="true">·</span>
                <a href="/lab" className="welcome-nav-link">Lab</a>
                <span className="welcome-nav-dot" aria-hidden="true">·</span>
                <a href="/nook" className="welcome-nav-link">Nook</a>
                <span className="welcome-nav-dot" aria-hidden="true">·</span>
                <a href="/work" className="welcome-nav-link">Work with me</a>
              </nav>
              <SiteQuote variant="hero" />
            </div>
          </div>
        </div>
      )}

      {/* ── Site header ── */}
      <header className="fd-header">
        <a href="/" className="fd-logo" aria-label="Mohammad Khan — home">MOHAMMAD KHAN</a>
        <nav className="fd-nav" aria-label="Site">
          <a href="/train">Train of Thought</a>
          <a href="/library">Library</a>
          <a href="/lab">Lab</a>
          <a href="/nook">Nook</a>
          <a href="/work">Work with me</a>
        </nav>
        <button id="theme-toggle" className="fd-theme-btn" aria-label="Switch theme">
          <svg id="icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
               aria-hidden="true">
            <circle cx="12" cy="12" r="5"/>
            <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
            <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
          </svg>
          <svg id="icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
               aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
          </svg>
        </button>
      </header>

      {/* ── Hero ── */}
      <section className="fd-hero band">
        <div className="fd-hero-left">
          <HeroLine className="fd-h1" />
          <p className="fd-subline">Engineer and writer. I&apos;m curious how things work, and why they go wrong.</p>

          <div className="fd-hero-actions">
            <a href="#wander" className="fd-btn-primary">{copy.startWandering} →</a>
            <a href="/work"   className="fd-btn-outlined">Work with me →</a>
          </div>
          <SubscribePill
            newsletterUrl={siteData.newsletterUrl}
            subscribers={siteData.subscribers}
            labelId="sub-email-hero"
          />
        </div>

        {/* PORTRAIT SLOT: add photo here later */}
      </section>

      {/* ── A few ways in ── */}
      <section className="fd-ways band" aria-label="A few ways in">
        <p className="fd-ways-hd">A FEW WAYS IN</p>

        {/* Train of Thought */}
        <a href="/train" className="fd-way-row">
          <TrainTile />
          <div className="fd-way-content">
            <span className="fd-way-title">Train of Thought</span>
            <span className="fd-way-sentence">{copy.trainSentence}</span>
            {trainChipTitles.length > 0 && (
              <span className="fd-way-chips">
                {copy.exampleRideLabel}{' '}{trainChipTitles.join(' → ')}
              </span>
            )}
          </div>
          <span className="fd-way-pill">{copy.trainPill}</span>
        </a>

        {/* Library */}
        <a href="/library" className="fd-way-row">
          <LibraryTile />
          <div className="fd-way-content">
            <span className="fd-way-title">Library</span>
            <span className="fd-way-sentence">{libSentence}</span>
          </div>
          <span className="fd-way-pill">{copy.libraryPill}</span>
        </a>

        {/* Lab */}
        <a href="/lab" className="fd-way-row">
          <LabTile />
          <div className="fd-way-content">
            <span className="fd-way-title">Lab</span>
            <span className="fd-way-sentence">{copy.labSentence}</span>
          </div>
          <span className="fd-way-pill">{copy.labPill}</span>
        </a>
      </section>

      {/* ── Wander / Journeys ── */}
      {enrichedJourneys.length >= 3 && initialJourney && (
        <section id="wander" className="fd-exploring band" aria-label="Wander">
          <p className="fd-exp-label">A QUESTION WORTH ASKING</p>
          <div id="journey-announce" aria-live="polite" className="sr-only"></div>
          <div className="fd-wander-inner">
            <div id="journey-spark">
              <h2 id="journey-question" className="fd-wander-h2" tabIndex={-1}>
                {initialJourney.question}
              </h2>
              <p id="journey-before" className="fd-journey-before">
                {initialJourney.before}
              </p>
            </div>
            <div id="journey-stops"></div>
            <div className="fd-exp-actions">
              <button id="journey-keep-going" className="fd-btn-keep-going" type="button">
                I don&apos;t know. I&apos;m curious to learn more
              </button>
              <button id="journey-another" className="fd-wcard-another" type="button">
                Another question ↻
              </button>
              <button id="journey-copy" className="fd-btn-ghost" type="button">
                Copy link
              </button>
            </div>
            <p id="wander-idle" className="fd-wander-idle" aria-hidden="true">
              {copy.idleLine}
            </p>
          </div>
        </section>
      )}

      {/* ── Footer ── */}
      <footer className="fd-footer band">
        <a href="/" className="fd-footer-logo" aria-label="Mohammad Khan — home">
          MOHAMMAD KHAN
        </a>
        <div className="fd-footer-links">
          <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <span aria-hidden="true">·</span>
          <a href={SUBSTACK_URL} target="_blank" rel="noopener noreferrer">Substack</a>
        </div>
        <p className="fd-footer-byline">{copy.footer}</p>
      </footer>

      <SiteQuote variant="footer" />

      {/* ── Mobile bottom tab bar ── */}
      <nav className="fd-tabs" aria-label="Pages">
        <a href="/" aria-current="page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          Home
        </a>
        <a href="/train">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="2"/>
            <line x1="4" y1="12" x2="20" y2="12"/>
            <line x1="12" y1="4" x2="12" y2="20"/>
          </svg>
          Train
        </a>
        <a href="/library">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
          </svg>
          Library
        </a>
        <a href="/lab">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 3H15"/>
            <path d="M10 3v6l-4 9a1 1 0 0 0 .9 1.5h10.2A1 1 0 0 0 18 18l-4-9V3"/>
          </svg>
          Lab
        </a>
        <a href="/nook">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
          </svg>
          Nook
        </a>
      </nav>

      <ReaderPanel />
      <script
        id="wander-data"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: wanderJson }}
      />
      <script
        id="journey-data"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: journeyJson }}
      />
      <Script src="/reader.js" strategy="afterInteractive" />
      <Script src="/home.js" strategy="afterInteractive" />
    </>
  );
}
