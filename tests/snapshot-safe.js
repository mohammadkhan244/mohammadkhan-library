#!/usr/bin/env node
// Asserts that lib/snapshot.json contains no forbidden terms.
// Run: node tests/snapshot-safe.js
// Exits 0 on pass, 1 on failure.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const snapshotPath = join(__dir, '..', 'lib', 'snapshot.json');
const raw = readFileSync(snapshotPath, 'utf8');

const FORBIDDEN = [
  'Concept',
  'Price Point',
  'My Products',
  'Working draft',
  'baeb195e',          // My Products data source UUID
];

let failed = false;
for (const term of FORBIDDEN) {
  if (raw.includes(term)) {
    console.error(`FAIL: forbidden term found in snapshot.json: "${term}"`);
    failed = true;
  }
}

if (!failed) {
  const parsed = JSON.parse(raw);
  const projectCount = (parsed.siteContent || []).filter(x => x.type === 'Project').length;
  const toolCount    = (parsed.siteContent || []).filter(x => x.type === 'Tool').length;
  console.log(`PASS snapshot-safe — ${projectCount} projects, ${toolCount} tools, no forbidden terms`);
  process.exit(0);
} else {
  process.exit(1);
}
