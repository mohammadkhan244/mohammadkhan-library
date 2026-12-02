'use client';
import { useState, useEffect } from 'react';
import LabCard from './LabCard';

const TYPE_MAP = {
  'Digital Tool': 'tools',
  'Workshop':     'workshops',
  'Series':       'series',
  'Card Deck':    'card-decks',
};

const TYPE_CHIPS = [
  { val: 'tools',       label: 'Tools' },
  { val: 'workshops',   label: 'Workshops' },
  { val: 'series',      label: 'Series' },
  { val: 'card-decks',  label: 'Card decks' },
];

const STATUS_CHIPS = [
  { val: 'live',          label: 'Live' },
  { val: 'still-cooking', label: 'Still cooking' },
];

// Story Map is hardcoded; it counts as Tools + Live for filter purposes
const SM_TYPE   = 'tools';
const SM_STATUS = 'live';

function pillText(ty) {
  if (ty === 'Digital Tool') return 'Try it →';
  if (ty === 'Series')       return 'See the series →';
  if (ty === 'Workshop')     return 'See the workshop →';
  if (ty === 'Card Deck')    return 'Peek inside →';
  return 'Take a look →';
}

function ChipRow({ chips, selected, all, onSelect }) {
  return (
    <div className="fc-chips" role="group">
      <button className="fc-chip" aria-pressed={!selected} onClick={() => onSelect('')}>
        {all}
      </button>
      {chips.filter(c => c.count > 0).map(c => (
        <button
          key={c.val}
          className="fc-chip"
          aria-pressed={selected === c.val}
          onClick={() => onSelect(c.val === selected ? '' : c.val)}
        >
          {c.label} <span className="fc-count">{c.count}</span>
        </button>
      ))}
    </div>
  );
}

export default function LabProductGrid({ tools }) {
  const [type,   setType]   = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setType(sp.get('type') || '');
    setStatus(sp.get('status') || '');
  }, []);

  function pushParams(t, s) {
    const p = new URLSearchParams();
    if (t) p.set('type', t);
    if (s) p.set('status', s);
    const qs = p.toString();
    history.pushState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
  }

  const annotated = tools.map(t => ({
    ...t,
    _typeKey:   TYPE_MAP[t.ty] || 'tools',
    _statusKey: t.st === 'Launched' ? 'live' : 'still-cooking',
  }));

  // Counts include Story Map
  const typeCounts   = { [SM_TYPE]:   1 };
  const statusCounts = { [SM_STATUS]: 1 };
  for (const t of annotated) {
    typeCounts[t._typeKey]     = (typeCounts[t._typeKey]   || 0) + 1;
    statusCounts[t._statusKey] = (statusCounts[t._statusKey] || 0) + 1;
  }

  const smVisible = (!type || type === SM_TYPE) && (!status || status === SM_STATUS);
  const filtered  = annotated.filter(t =>
    (!type   || t._typeKey   === type) &&
    (!status || t._statusKey === status)
  );
  const shown = (smVisible ? 1 : 0) + filtered.length;
  const total = 1 + tools.length;

  const typeChips   = TYPE_CHIPS.map(c => ({ ...c, count: typeCounts[c.val]   || 0 }));
  const statusChips = STATUS_CHIPS.map(c => ({ ...c, count: statusCounts[c.val] || 0 }));

  return (
    <div>
      <div className="lb-filter">
        <ChipRow
          chips={typeChips}
          selected={type}
          all="All"
          onSelect={v => { setType(v); pushParams(v, status); }}
        />
        <ChipRow
          chips={statusChips}
          selected={status}
          all="All"
          onSelect={v => { setStatus(v); pushParams(type, v); }}
        />
      </div>
      <p className="lb-count">Showing {shown} of {total}</p>
      <div className="lb-grid">
        {smVisible && (
          <LabCard
            imgSrc="/tools/posters/story-map.svg"
            imgAlt="Story Map"
            stage="LIVE"
            title="Story Map"
            line="Test a big decision before you have to live with it."
            href="https://story-graph-three.vercel.app/"
            pillText="Try it →"
          />
        )}
        {filtered.map(t => (
          <LabCard
            key={t._slug}
            imgSrc={t._imgSrc}
            imgAlt={t.t}
            stage={t.st === 'Launched' ? 'LIVE' : 'STILL COOKING'}
            title={t.t}
            line={t._line}
            href={t._href}
            pillText={pillText(t.ty)}
          />
        ))}
        {shown === 0 && (
          <p className="lb-empty">Nothing here yet. Try another filter.</p>
        )}
      </div>
    </div>
  );
}
