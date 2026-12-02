'use client';
import { useState, useEffect } from 'react';

const CAT_ORDER = ['Engineering', 'Software', 'Filmmaking', 'Humanitarian', 'STEM Teaching', 'Consulting', 'Writing'];

function fmtDate(d) {
  return new Date(d.length > 7 ? d + 'T12:00' : d + '-15T12:00')
    .toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function dateSpan(p) {
  return fmtDate(p.d) + (p.ongoing ? ' – Ongoing' : p.end ? ' – ' + fmtDate(p.end) : '');
}

export default function LabProjectGrid({ projects }) {
  const [cat, setCat] = useState('');

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setCat(sp.get('cat') || '');
  }, []);

  function selectCat(val) {
    const next = val === cat ? '' : val;
    setCat(next);
    const sp = new URLSearchParams(window.location.search);
    if (next) sp.set('cat', next); else sp.delete('cat');
    history.pushState(null, '', window.location.pathname + (sp.toString() ? '?' + sp.toString() : ''));
  }

  const catCounts = {};
  for (const p of projects) catCounts[p.cat] = (catCounts[p.cat] || 0) + 1;

  const filtered = cat ? projects.filter(p => p.cat === cat) : projects;

  return (
    <section className="lb-projects">
      <h2 className="lb-projects-h2">Projects</h2>
      <div className="lb-filter">
        <div className="fc-chips" role="group">
          <button className="fc-chip" aria-pressed={!cat} onClick={() => selectCat('')}>
            All <span className="fc-count">{projects.length}</span>
          </button>
          {CAT_ORDER.filter(c => catCounts[c] > 0).map(c => (
            <button key={c} className="fc-chip" aria-pressed={cat === c} onClick={() => selectCat(c)}>
              {c} <span className="fc-count">{catCounts[c]}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="lb-count">Showing {filtered.length} of {projects.length}</p>
      {filtered.length === 0 && (
        <p className="lb-empty">Nothing here yet. Try another filter.</p>
      )}
      <div className="lb-proj-grid">
        {filtered.map((p, i) => (
          <article key={i} className="lb-proj-card">
            <span className="lb-proj-cat">{p.cat}</span>
            <h3 className="lb-proj-title">{p.t}</h3>
            <p className="lb-proj-when">{dateSpan(p)}</p>
            {p.one && <p className="lb-proj-line">{p.one}</p>}
            {p.links.length > 0 && (
              <div className="lb-proj-links">
                {p.links.map(([label, url], j) => (
                  <a
                    key={j}
                    href={url}
                    className="lb-card-pill lb-proj-pill"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
