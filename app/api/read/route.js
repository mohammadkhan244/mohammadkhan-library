import { NextResponse } from 'next/server';
import { notion } from '../../../lib/notion';

const BODY_TYPES = new Set([
  'paragraph', 'heading_1', 'heading_2', 'heading_3',
  'bulleted_list_item', 'numbered_list_item', 'quote',
]);

function blockTypeKey(type) {
  if (type === 'heading_1')          return 'h1';
  if (type === 'heading_2')          return 'h2';
  if (type === 'heading_3')          return 'h3';
  if (type === 'bulleted_list_item') return 'li';
  if (type === 'numbered_list_item') return 'oli';
  if (type === 'quote')              return 'q';
  return 'p';
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const nid  = searchParams.get('nid');
  const type = searchParams.get('type'); // 'story' | 'post'

  if (!nid || !type) {
    return NextResponse.json({ error: 'missing params' }, { status: 400 });
  }
  if (!process.env.NOTION_TOKEN) {
    return NextResponse.json({ error: 'no token' }, { status: 503 });
  }

  try {
    const data   = await notion(`blocks/${nid}/children?page_size=100`);
    const blocks = data.results || [];

    let cutIdx = blocks.length;

    if (type === 'post') {
      // SAFETY RULE: only render blocks ABOVE the first divider.
      // Fail closed — return nothing if there is no divider.
      const divIdx = blocks.findIndex(b => b.type === 'divider');
      if (divIdx === -1) {
        console.warn(`/api/read post ${nid}: no divider found — failing closed`);
        return NextResponse.json({ body: [], fallback: true });
      }
      cutIdx = divIdx;
    }

    const nodes = [];
    let skipped = 0;
    for (const b of blocks.slice(0, cutIdx)) {
      if (!BODY_TYPES.has(b.type)) { skipped++; continue; }
      const rt   = b[b.type]?.rich_text || [];
      const runs = rt
        .map(t => ({ text: t.plain_text, href: t.href || null }))
        .filter(r => r.text);
      if (!runs.length) continue;
      nodes.push({ t: blockTypeKey(b.type), runs });
    }
    if (skipped > 0) console.log(`/api/read ${nid}: skipped ${skipped} non-body blocks`);

    // Final safety gate: forbidden strings must never escape to the client.
    const raw = JSON.stringify(nodes);
    if (raw.includes('Working draft') || /\{[A-Za-z_]/.test(raw)) {
      console.error(`/api/read ${nid}: forbidden content detected — failing closed`);
      return NextResponse.json({ body: [], fallback: true });
    }

    return NextResponse.json({ body: nodes });
  } catch (e) {
    console.error(`/api/read ${nid}:`, e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
