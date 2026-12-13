'use client';
import { useEffect, useState } from 'react';

const PHRASES = [
  { text: 'write stories', color: '#064f6e' },
  { text: 'write essays',  color: '#34454c' },
  { text: 'build tools',   color: '#ae5224' },
];
const INTERVAL = 3000;
const FADE     = 200;

// Widest phrase — keeps the slot width stable so the tail never jumps.
const SIZER_PHRASE = 'write stories';

export default function HeroLine({ tag: Tag = 'h1', className, id }) {
  const [idx, setIdx] = useState(0);
  const [vis, setVis] = useState(true);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      setVis(false);
      setTimeout(() => {
        setIdx(i => (i + 1) % PHRASES.length);
        setVis(true);
      }, FADE);
    }, INTERVAL);
    return () => clearInterval(timer);
  }, []);

  const phrase = PHRASES[idx];
  return (
    <Tag className={className} id={id}>
      {/* slot line — white-space:nowrap keeps it on one line; inline-grid sizer prevents reflow */}
      <span className="fd-hero-slot">
        {'I '}
        <span className="fd-h1-wrap">
          <span className="fd-h1-sizer" aria-hidden="true">{SIZER_PHRASE}</span>
          <span
            className="fd-phrase-accent"
            style={{ textDecorationColor: phrase.color, opacity: vis ? 1 : 0, transition: `opacity ${FADE}ms` }}
          >
            {phrase.text}
          </span>
        </span>
      </span>
      {/* tail line — always starts on its own line */}
      <span className="fd-hero-tail">{'to think through hard questions.'}</span>
    </Tag>
  );
}
