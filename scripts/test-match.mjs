/**
 * scripts/test-match.mjs
 * Runs 20 test queries against public/match-index.json and reports accuracy.
 * Target: top-1 >= 60%, top-3 >= 80%, nonsense below threshold.
 *
 * Usage: node scripts/test-match.mjs
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dir = dirname(fileURLToPath(import.meta.url));
const index  = JSON.parse(readFileSync(join(__dir, '../public/match-index.json'), 'utf8'));

// ── same logic as public/match.js ─────────────────────────────────────────────

const STOP = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','is','it','its',
  'be','was','are','were','been','have','has','had','do','does','did','will',
  'would','could','should','may','might','shall','can','need','i','you','he',
  'she','we','they','me','him','her','us','them','my','your','his','our','their',
  'this','that','these','those','what','which','who','when','where','why','how',
  'all','both','each','few','more','most','other','some','such','no','not','only',
  'same','so','than','too','very','just','about','above','after','before','by',
  'from','here','into','like','near','now','off','out','over','since','through',
  'under','until','up','with','without','there','then','than','its','also',
  'one','two','three','new','old','good','big','own','long','right','still',
]);

function tokenize(text) {
  if (!text) return [];
  return text.toLowerCase().replace(/https?:\/\/\S+/g, '').split(/[^a-z]+/).filter(w => w.length >= 3 && !STOP.has(w));
}

function tokMatch(qt, iw) {
  if (qt === iw) return true;
  if (qt.length >= 4 && iw.startsWith(qt)) return true;
  if (iw.length >= 4 && qt.startsWith(iw)) return true;
  return false;
}

function bm25Score(qToks, doc, idf, avgDl) {
  const k1 = 1.2, b = 0.75;
  const dl  = doc.dl || 1;
  let score = 0;
  const matched = [];
  for (const qt of qToks) {
    let tf = 0;
    for (const [w, freq] of Object.entries(doc.toks)) {
      if (tokMatch(qt, w)) tf += freq;
    }
    if (tf === 0) continue;
    const idfVal = idf[qt] || (idf[Object.keys(doc.toks).find(w => tokMatch(qt, w))] || 0.5);
    score += idfVal * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgDl));
    if (!matched.includes(qt)) matched.push(qt);
  }
  return { score, matched };
}

function lexiconScore(qToks, lexicon) {
  const scores = {};
  for (const [thread, seeds] of Object.entries(lexicon)) {
    let hits = 0;
    const hitWords = [];
    for (const qt of qToks) {
      for (const seed of seeds) {
        if (tokMatch(qt, seed)) { hits++; if (!hitWords.includes(qt)) hitWords.push(qt); break; }
      }
    }
    scores[thread] = { score: hits / Math.max(1, Math.sqrt(seeds.length)), hitWords, hits };
  }
  return scores;
}

function findMatch(query) {
  const raw = query.toLowerCase().trim().slice(0, 280);
  const rawToks = tokenize(raw);

  // synonym expansion
  const expanded = [...rawToks];
  for (const w of rawToks) {
    for (const syn of (index.synonyms[w] || [])) {
      if (!expanded.includes(syn)) expanded.push(syn);
    }
  }
  const qToks = [...new Set(expanded)];
  if (qToks.length === 0) return null;

  // BM25
  const docResults = index.docs.map(doc => {
    const r = bm25Score(qToks, doc, index.idf, index.avgDl);
    return { doc, score: r.score, matched: r.matched };
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score);

  // Lexicon
  const lexScores = lexiconScore(qToks, index.lexicon);

  // Doc voting
  const totalDocScore = docResults.reduce((s, r) => s + r.score, 0) || 1;
  const docVotes = {};
  for (const r of docResults.slice(0, 10)) {
    for (const thread of r.doc.thread) {
      docVotes[thread] = (docVotes[thread] || 0) + r.score / totalDocScore;
    }
  }

  // Combined thread score
  const allThreads = index.threads;
  const maxDocVote  = Math.max(...allThreads.map(t => docVotes[t] || 0), 0.001);
  const threadScores = {};
  for (const thread of allThreads) {
    const ls  = lexScores[thread]?.score || 0;
    const dv  = (docVotes[thread] || 0) / maxDocVote;
    threadScores[thread] = ls * 0.5 + dv * 0.5;
  }

  const sorted = allThreads.slice().sort((a, b) => threadScores[b] - threadScores[a]);
  const bestThread  = sorted[0];
  const bestScore   = threadScores[bestThread];

  if (bestScore < 0.08) return { thread: null, score: bestScore, belowThreshold: true };

  const allMatched  = docResults.slice(0, 5).flatMap(r => r.matched);
  const lexMatched  = lexScores[bestThread]?.hitWords || [];
  const matchedWords = [...new Set([...lexMatched, ...allMatched])].filter(w => !STOP.has(w)).slice(0, 4);

  const topStory    = docResults.find(r => r.doc.hasTowns && r.doc.thread.includes(bestThread))
                   || docResults.find(r => r.doc.hasTowns);

  return {
    thread:   bestThread,
    top3:     sorted.slice(0, 3),
    score:    bestScore,
    matchedWords,
    storyId:  topStory?.doc.id || null,
    belowThreshold: false,
  };
}

// ── test cases ────────────────────────────────────────────────────────────────

const REAL  = 'How do we know what is real?';
const FUTR  = 'What do we owe the future?';
const LIFE  = 'What is a life worth?';
const SYS   = 'Why do systems protect themselves?';
const MAKE  = 'Why make things no one asked for?';
const TECH  = 'What does technology take from us?';

const cases = [
  // Clear matches
  { q: 'why do we trust spreadsheets more than stories',          expected: REAL  },
  { q: 'should I care about people who aren\'t born yet',         expected: FUTR  },
  { q: 'why does my company never change',                        expected: SYS   },
  { q: 'is my work worth anything',                               expected: LIFE  },
  { q: 'what is the point of making things nobody asked for',     expected: MAKE  },
  { q: 'my phone is eating my attention',                         expected: TECH  },
  { q: 'do algorithms decide what I see',                         expected: TECH  },
  { q: 'what do I leave behind for my grandchildren',             expected: FUTR  },
  { q: 'why can\'t I quit social media',                          expected: TECH  },
  { q: 'how do institutions resist change',                       expected: SYS   },
  { q: 'what makes life meaningful',                              expected: LIFE  },
  { q: 'is creativity productive',                                expected: MAKE  },
  { q: 'can I trust the news',                                    expected: REAL  },
  { q: 'what do we owe children we\'ll never meet',               expected: FUTR  },
  { q: 'why do organizations move so slowly',                     expected: SYS   },
  { q: 'is a high salary a good reason to do work you hate',      expected: LIFE  },
  { q: 'why do people make art nobody sees',                      expected: MAKE  },
  { q: 'screen time is stealing my focus',                        expected: TECH  },
  { q: 'how do I know if something is true',                      expected: REAL  },
  { q: 'what am I actually building my life for',                 expected: LIFE  },
  // Should fall below threshold
  { q: 'asdf',                      expected: null },
  { q: 'pizza recipe',              expected: null },
  { q: 'xkcd1234',                  expected: null },
  { q: 'aaaaaaa',                   expected: null },
];

// ── run ───────────────────────────────────────────────────────────────────────

let top1Pass = 0, top3Pass = 0, total = 0, nonsensePass = 0, nonsenseTotal = 0;
const details = [];

for (const { q, expected } of cases) {
  const r = findMatch(q);
  const isNonsense = expected === null;

  if (isNonsense) {
    nonsenseTotal++;
    const ok = !r || r.belowThreshold;
    if (ok) nonsensePass++;
    details.push({ q, expected: 'below-threshold', got: r?.thread || (r?.belowThreshold ? '(none — ✓)' : '???'), ok });
    continue;
  }

  total++;
  const hit1 = r?.thread === expected;
  const hit3 = r?.top3?.includes(expected);
  if (hit1) top1Pass++;
  if (hit3) top3Pass++;
  details.push({ q, expected, got: r?.thread || '(none)', score: r?.score?.toFixed(3), ok: hit1, top3: hit3 });
}

console.log('\n── Match Index Test Results ─────────────────────────────────────────\n');
for (const d of details) {
  const mark = d.ok ? '✓' : (d.top3 ? '~' : '✗');
  if (d.expected === 'below-threshold') {
    const mark2 = d.got.includes('✓') ? '✓' : '✗';
    console.log(`  ${mark2} [nonsense] "${d.q.slice(0,45)}" → ${d.got}`);
  } else {
    const scoreStr = d.score ? ` (score ${d.score})` : '';
    console.log(`  ${mark} "${d.q.slice(0,52)}" → ${d.got}${d.ok ? '' : ` (want ${d.expected.slice(0,20)})`}${scoreStr}`);
  }
}

console.log('\n── Summary ──────────────────────────────────────────────────────────');
console.log(`  Top-1 accuracy : ${top1Pass}/${total} = ${(100*top1Pass/total).toFixed(0)}%`);
console.log(`  Top-3 accuracy : ${top3Pass}/${total} = ${(100*top3Pass/total).toFixed(0)}%`);
console.log(`  Nonsense below threshold: ${nonsensePass}/${nonsenseTotal}`);
console.log(`  Target: top-1 ≥ 60%, top-3 ≥ 80%, nonsense ${nonsenseTotal}/${nonsenseTotal}\n`);
