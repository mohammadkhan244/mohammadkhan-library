#!/usr/bin/env node
// Safety test: asserts that the /api/read body-filtering logic never lets
// "Working draft" or {placeholder} tokens reach the output.
// Run: node tests/post-body-safety.js
// Exits 0 on pass, 1 on failure.

// ── Replicate the route's pure filtering logic ───────────────────────────────

const BODY_TYPES = new Set([
  'paragraph', 'heading_1', 'heading_2', 'heading_3',
  'bulleted_list_item', 'numbered_list_item', 'quote',
]);

function blockTypeKey(type) {
  if (type === 'heading_1') return 'h1';
  if (type === 'heading_2') return 'h2';
  if (type === 'heading_3') return 'h3';
  if (type === 'bulleted_list_item') return 'li';
  if (type === 'numbered_list_item') return 'oli';
  if (type === 'quote') return 'q';
  return 'p';
}

function richText(arr) {
  return (arr || []).map(rt => ({
    text: rt.plain_text || '',
    href: rt.href || null,
  }));
}

function filterBody(blocks, type) {
  let cutIdx = blocks.length;
  if (type === 'post') {
    const divIdx = blocks.findIndex(b => b.type === 'divider');
    if (divIdx === -1) return { body: [], fallback: true };
    cutIdx = divIdx;
  }

  const nodes = [];
  for (const b of blocks.slice(0, cutIdx)) {
    if (!BODY_TYPES.has(b.type)) continue;
    const key = blockTypeKey(b.type);
    const inner = b[b.type] || {};
    nodes.push({ t: key, runs: richText(inner.rich_text) });
  }

  const raw = JSON.stringify(nodes);
  if (raw.includes('Working draft') || /\{[A-Za-z_]/.test(raw)) {
    return { body: [], fallback: true };
  }
  return { body: nodes };
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

function rt(text, href) {
  return { plain_text: text, href: href || null };
}
function para(text) {
  return { type: 'paragraph', paragraph: { rich_text: [rt(text)] } };
}
function heading2(text) {
  return { type: 'heading_2', heading_2: { rich_text: [rt(text)] } };
}
function divider() {
  return { type: 'divider', divider: {} };
}
function toggle(text) {
  return { type: 'toggle', toggle: { rich_text: [rt(text)] } };
}

// Fixture 1: post with divider; forbidden content only below divider
const fixture1 = [
  para('This is the opening paragraph.'),
  heading2('The core idea'),
  para('More good content here.'),
  divider(),
  para('Read the original post'),               // below divider — must be cut
  toggle('Consequence-based rewrite · Working draft'),
  para('{placeholder_title} goes here'),
];

// Fixture 2: post with NO divider — must fail closed
const fixture2 = [
  para('No divider anywhere.'),
  para('Safe content.'),
];

// Fixture 3: story (no divider rule); fixture contains forbidden text
// to verify the secondary guard fires
const fixture3 = [
  para('Good story content.'),
  para('Consequence-based rewrite · Working draft · {author_name}'),
];

// Fixture 4: clean post — should return body nodes
const fixture4 = [
  para('Clean paragraph one.'),
  heading2('Section heading'),
  para('Clean paragraph two.'),
  divider(),
  para('After divider — must be stripped.'),
];

// ── Run assertions ────────────────────────────────────────────────────────────

let failed = false;

function assert(condition, message) {
  if (!condition) {
    console.error('FAIL: ' + message);
    failed = true;
  } else {
    console.log('PASS: ' + message);
  }
}

// Fixture 1
const r1 = filterBody(fixture1, 'post');
assert(!r1.fallback, 'fixture1: divider present, should NOT fall back');
const r1raw = JSON.stringify(r1.body);
assert(!r1raw.includes('Working draft'), 'fixture1: "Working draft" must not appear in output');
assert(!/\{[A-Za-z_]/.test(r1raw), 'fixture1: {placeholder} must not appear in output');
assert(!r1raw.includes('Read the original post'), 'fixture1: content below divider must be stripped');

// Fixture 2
const r2 = filterBody(fixture2, 'post');
assert(r2.fallback, 'fixture2: no divider → must fall back');
assert(r2.body.length === 0, 'fixture2: fallback body must be empty');

// Fixture 3 — secondary guard on story type
const r3 = filterBody(fixture3, 'story');
assert(r3.fallback, 'fixture3: "Working draft" in story body → secondary guard fires, must fall back');
assert(r3.body.length === 0, 'fixture3: fallback body must be empty');

// Fixture 4 — clean post
const r4 = filterBody(fixture4, 'post');
assert(!r4.fallback, 'fixture4: clean post should NOT fall back');
assert(r4.body.length === 3, 'fixture4: exactly 3 nodes above divider (p + h2 + p)');

// ── Result ────────────────────────────────────────────────────────────────────

if (failed) {
  console.error('\npost-body-safety: FAILED');
  process.exit(1);
} else {
  console.log('\npost-body-safety: all checks passed');
}
