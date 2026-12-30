import Script from 'next/script';
import { getLibrary, getJourneys } from '../../lib/notion';
import { classifyTowns, TOWNS } from '../../lib/towns';
import journeyQs from '../../data/questions.json';
import threadQs from '../../data/thread-questions.json';
import { copy } from '../../data/copy';
import ReaderPanel from '../../components/ReaderPanel';

export const revalidate = 3600;

export async function generateMetadata({ searchParams }) {
  const sp = await searchParams;
  const r   = sp?.r || '';
  const s   = sp?.s || '';
  const c   = sp?.c || '';
  const car = sp?.car || '';
  // departure link: ?d=YYYY-MM-DD&t=HH:MM — treat as lobby (no ride OG)
  if (!r && sp?.d && sp?.t) {
    return {
      title: `Train of Thought · ${sp.t} departure · Mohammad Khan`,
      description: 'A reading journey through subjects. Board a train, ride between towns, pick up pieces along the way.',
      twitter: { card: 'summary_large_image' },
    };
  }

  const base = {
    description:
      'A reading journey through subjects. Board a train, ride between towns, pick up pieces along the way.',
    twitter: { card: 'summary_large_image' },
  };

  if (!r) {
    return {
      ...base,
      title: 'Train of Thought · Mohammad Khan',
      openGraph: {
        title: 'Train of Thought · Mohammad Khan',
        description: base.description,
        images: [{ url: '/og/ride', width: 1200, height: 630 }],
      },
    };
  }

  const towns = r.split(',').filter(Boolean);
  const firstName = TOWNS.find((t) => t.id === towns[0])?.name || towns[0] || 'Sci-Fi';
  const lastName  = TOWNS.find((t) => t.id === towns[towns.length - 1])?.name || towns[towns.length - 1] || 'Philosophy';
  const title = `A ride from ${firstName} to ${lastName} · Train of Thought`;
  const desc  = `A train journey through Mohammad Khan's writing, from ${firstName} to ${lastName}.`;

  const params = new URLSearchParams({ r });
  if (s)   params.set('s', s);
  if (c)   params.set('c', c);
  if (car) params.set('car', car);

  return {
    ...base,
    title,
    description: desc,
    openGraph: {
      title: `A ride from ${firstName} to ${lastName}`,
      description: desc,
      images: [{ url: `/og/ride?${params}`, width: 1200, height: 630 }],
      type: 'website',
    },
    twitter: { card: 'summary_large_image', title: `A ride from ${firstName} to ${lastName}` },
  };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

export default async function TrainPage() {
  const [data, rawJourneys] = await Promise.all([getLibrary(), getJourneys()]);

  // ── Journey enrichment (same logic as homepage) ──────────────
  const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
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
    const pieceTags  = { thread: new Set(), subjects: new Set() };
    for (const p of remaining) {
      p.thread.forEach(t => pieceTags.thread.add(t));
      p.subjects.forEach(s => pieceTags.subjects.add(s));
    }
    const allPieceUrls = new Set(allPieces.map(p => p.url));
    const extra = [...data.stories.map(s => ({ ...s, _type: 'story' })), ...data.posts.map(p => ({ ...p, _type: 'post' }))]
      .filter(item => !allPieceUrls.has(item.url) &&
        (item.thread?.some(t => pieceTags.thread.has(t)) || item.subjects?.some(s => pieceTags.subjects.has(s))))
      .slice(0, 3)
      .map(item => ({ type: item._type, title: item.t, url: item.url, nid: item.nid, readOnSite: item.readOnSite || false }));
    const pickPiece = p => ({ type: p.type, title: p.title, url: p.url, nid: p.nid, readOnSite: p.readOnSite || false });
    return {
      slug:            slugify(j.name),
      name:            j.name,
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

  const townedStories = data.stories
    .filter(s => s.f && s.d)
    .map(s => {
      const towns = classifyTowns(s);
      return {
        id: 's-' + (s.w || s.t.slice(0, 20).replace(/[^a-z0-9]/gi, '-').toLowerCase()),
        t: s.t, w: s.w, f: s.f, wc: s.wc || 0, d: s.d,
        url: s.url, aw: s.aw || '', fav: s.fav || false,
        nid: s.nid, readOnSite: s.readOnSite || false,
        thread: s.thread || [],
        question:    s.question    || null,
        discovery:   s.discovery   || null,
        why:         s.why         || null,
        nextQuestion: s.nextQuestion || null,
        towns,
      };
    })
    .filter(s => s.towns.length > 0);

  const trainData = {
    stories: townedStories,
    towns: TOWNS,
    journeys:         enrichedJourneys.length >= 3 ? enrichedJourneys : [],
    journeyQuestions: journeyQs,
    threadQuestions:  threadQs,
    trainCopy:        copy.train,
    connections:      data.connections     || [],
    offLinePosts:     data.posts.map(p => ({ nid: p.nid, t: p.t, url: p.url, readOnSite: p.readOnSite || false })),
    offLineBooks:     (data.notionBooks    || []).map(b => ({ nid: b.nid, t: b.t, url: b.url || '' })),
    offLineTools:     (data.tools          || []).map(t => ({ nid: t.nid, t: t.t, url: t.url || '' })),
    offLineProjects:  (data.projects       || []).map(p => ({ nid: p.nid, t: p.t, url: p.url || p.link1 || '' })),
  };
  const json = JSON.stringify(trainData).replace(/</g, '\\u003c');

  return (
    <>
      {/* ── Chrome header ── */}
      <div className="train-chrome">
        <a className="train-home" href="/">
          <span className="train-name">Mohammad Khan</span>
        </a>
        <nav className="train-nav">
          <a href="/">Home</a>
          <a href="/train" aria-current="page">Train</a>
          <a href="/library">Library</a>
          <a href="/lab">Lab</a>
          <a href="/nook">Nook</a>
        </nav>
        <button id="train-theme" aria-label="Switch theme" className="train-theme-btn">
          <svg id="t-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          <svg id="t-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
      </div>

      {/* ── Main content ── */}
      <div className="train-wrap" id="train-wrap">

        {/* ── Lobby ── */}
        <div className="train-lobby" id="train-lobby">

          {/* ── Train landing block ── */}
          <div id="train-landing" className="train-landing">
            <h1 className="train-landing-hd">Hop on a thought.</h1>
            <p className="train-landing-sub">Every stop is something I wrote. Ride a question, change trains when something catches you, and take a ticket home to share.</p>
            <div className="train-entry-cards">
              <button className="train-entry-card" id="entry-random">
                <span className="train-entry-card-title">Hop on a random thought</span>
                <span className="train-entry-card-desc">Let the timetable pick for you.</span>
              </button>
              <button className="train-entry-card" id="entry-pick">
                <span className="train-entry-card-title">Pick a question</span>
                <span className="train-entry-card-desc">Browse the departures board and choose your destination.</span>
              </button>
              <button className="train-entry-card" id="entry-custom">
                <span className="train-entry-card-title">Bring your own thought</span>
                <span className="train-entry-card-desc">Type what&apos;s on your mind and we&apos;ll find the closest ride.</span>
              </button>
            </div>
            <div id="entry-custom-form" className="entry-custom-form" hidden aria-label="Find your ride">
              <label htmlFor="custom-thought-input" className="custom-thought-label">What are you wondering about?</label>
              <div className="custom-thought-row">
                <input type="text" id="custom-thought-input" className="custom-thought-input"
                       placeholder="e.g. why do we stop questioning things"
                       maxLength={280} autoComplete="off" spellCheck={false} />
                <button className="custom-thought-btn" id="custom-thought-submit">Find my train</button>
              </div>
              <p className="custom-thought-hint" id="custom-thought-hint" aria-live="polite" aria-atomic="true"></p>
              <div className="custom-thought-chips" role="group" aria-label="Example thoughts">
                <button className="custom-thought-chip">Why do we trust spreadsheets more than stories</button>
                <button className="custom-thought-chip">Should I care about people who aren&apos;t born yet</button>
                <button className="custom-thought-chip">Why can&apos;t I quit social media</button>
              </div>
            </div>
            <button className="train-landing-toggle" id="train-landing-toggle">How the train works ▾</button>
          </div>

          <p className="lobby-intro">Pick a train. Each one takes you through my writing, stop by stop.</p>
          <div className="depart-board" id="depart-board" aria-live="polite">
            <div className="depart-hd">
              <span className="depart-title">DEPARTURES</span>
              <span className="depart-clock" id="depart-clock" aria-live="off">--:--</span>
            </div>
            <div className="depart-col-hd" aria-hidden="true">
              <span className="dc-time">TIME</span>
              <span className="dc-dest">DESTINATION</span>
              <span className="dc-line">LINE</span>
              <span className="dc-status">STATUS</span>
              <span></span>
            </div>
            <div className="depart-rows" id="depart-rows" />
          </div>
          <div id="depart-just-left" aria-live="polite" />
          <div className="depart-lobby-meta">
            <button id="depart-timetable-btn" className="btn-ghost">Today&apos;s timetable</button>
          </div>
          <div id="depart-timetable" hidden>
            <div id="depart-timetable-inner" />
          </div>
          <div className="lobby-actions">
            <button className="btn-primary" id="board-random">Board a random train →</button>
          </div>
        </div>

        {/* ── Ride ── */}
        <div className="train-ride" id="train-ride" hidden>
          <div className="route-strip-wrap">
            <div className="route-hd">
              <p className="route-label" id="route-label">Your route</p>
              <div className="route-hd-right">
                <button className="btn-carriage-open" id="carriage-open" hidden>Your carriage · 0 of 3</button>
                <button className="btn-share-ride" id="share-ride" aria-label="Share this ride" hidden>
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1 5.5A1.5 1.5 0 0 1 2.5 4h11A1.5 1.5 0 0 1 15 5.5v5A1.5 1.5 0 0 1 13.5 12h-11A1.5 1.5 0 0 1 1 10.5v-5z" stroke="currentColor" strokeWidth="1.5"/><path d="M5.5 4v8" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 1.5"/></svg>
                  <span className="btn-label">Share ride</span>
                </button>
              </div>
            </div>
            <div className="route-strip" id="route-bar" role="navigation" aria-label="Route stops" />
            <p id="j-cur-stop-name" className="j-cur-stop-name" aria-live="polite"></p>
          </div>

          <div className="ride-layout">
            <div className="ride-main">
              <div id="ride-opening" hidden />
              <div id="ride-connector" hidden />
              <div id="current-stop" />
              <div id="journey-q-card" />
              <div id="stop-footer" />
              <div id="ride-choices" hidden />
              <div id="out-window" />
              <div className="next-dep-wrap" id="next-dep-wrap">
                <div className="next-departures" id="next-departures" />
              </div>
              <div id="ride-combine-section" hidden />
              <div id="ride-ending" hidden />
            </div>
            <aside className="carriage-panel" id="carriage-panel" aria-label="Your carriage" />
          </div>
        </div>
      </div>

      {/* ── Carriage bar (fixed bottom, above mobile tabs) ── */}
      <div className="carriage-bar" id="carriage-bar" hidden>
        <div className="cb-chips" id="cb-chips" />
        <button className="cb-combine" id="cb-combine" hidden>Combine →</button>
      </div>

      {/* ── Change trains panel ── */}
      <div className="ct-panel" id="ct-panel" hidden role="dialog" aria-label="Change trains">
        <div className="ct-inner" id="ct-inner" />
      </div>

      {/* ── Carriage overlay (mobile bottom sheet) ── */}
      <div className="cp-overlay" id="cp-overlay" hidden role="dialog" aria-label="Your carriage">
        <div className="cp-sheet" id="cp-sheet" />
      </div>

      {/* ── Combine sheet ── */}
      <div className="combine-sheet" id="combine-sheet" hidden>
        <div className="combine-inner" id="combine-inner" />
      </div>

      {/* ── Share sheet ── */}
      <div className="share-sheet" id="share-sheet" hidden>
        <div className="share-inner">
          <div className="share-hd">
            <span className="share-title">Your ride</span>
            <button className="share-close" id="close-share" aria-label="Close">×</button>
          </div>
          <img id="share-ticket" className="share-ticket" alt="Ticket preview" />
          <div className="share-btns">
            <button id="sheet-share" className="btn-primary" hidden>Share</button>
            <button id="sheet-copy" className="btn-sec">Copy link</button>
          </div>
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true" id="share-announce" className="sr-only" />

      {/* ── Mobile bottom tabs ── */}
      <nav className="train-tabs" aria-label="Pages">
        <a href="/">Home</a>
        <a href="/train" aria-current="page">Train</a>
        <a href="/library">Library</a>
        <a href="/lab">Lab</a>
        <a href="/nook">Nook</a>
      </nav>

      {/* Strip stray ?tab= forwarded by /library redirect */}
      <script dangerouslySetInnerHTML={{ __html: `if(new URLSearchParams(location.search).has('tab')){history.replaceState({},'',location.pathname+(location.hash||''));}` }} />
      <ReaderPanel />
      <script id="train-data" type="application/json" dangerouslySetInnerHTML={{ __html: json }} />
      <Script src="/reader.js" strategy="afterInteractive" />
      <Script src="/train.js"  strategy="afterInteractive" />
      <Script src="/match.js"  strategy="afterInteractive" />
    </>
  );
}
