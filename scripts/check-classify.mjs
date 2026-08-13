/**
 * check-classify.mjs — the defensive parser in api/classify.js, exercised.
 *
 * Section 6b says to parse defensively and fall back to `minor`. That promise
 * is the reason a classifier having a bad day cannot cost someone the session
 * they just finished teaching — which makes it worth more than a comment.
 *
 *   node scripts/check-classify.mjs
 */

import { parseClassification } from '../api/classify.js';

const FALLBACK_SUMMARY = 'A teaching session with your sapling.';

const CASES = [
  {
    name: 'clean JSON',
    input: '{"type": "major", "summary": "Understood why closures capture by reference."}',
    expect: { type: 'major', summary: 'Understood why closures capture by reference.' },
  },
  {
    name: 'fenced with a language tag',
    input: '```json\n{"type": "minor", "summary": "Practised scales."}\n```',
    expect: { type: 'minor', summary: 'Practised scales.' },
  },
  {
    name: 'fenced without a language tag',
    input: '```\n{"type": "major", "summary": "Finally landed the kickflip."}\n```',
    expect: { type: 'major', summary: 'Finally landed the kickflip.' },
  },
  {
    name: 'chatty preamble around the object',
    input:
      'Here is the JSON you asked for:\n{"type":"minor","summary":"Read a chapter."}\nHope that helps!',
    expect: { type: 'minor', summary: 'Read a chapter.' },
  },
  {
    name: 'unknown type string becomes minor',
    input: '{"type": "breakthrough", "summary": "Something happened."}',
    expect: { type: 'minor', summary: 'Something happened.' },
  },
  {
    name: 'capitalised type is not major',
    input: '{"type": "Major", "summary": "Something happened."}',
    expect: { type: 'minor', summary: 'Something happened.' },
  },
  {
    name: 'summary of the wrong type falls back',
    input: '{"type": "major", "summary": 42}',
    expect: { type: 'major', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'missing summary falls back',
    input: '{"type": "major"}',
    expect: { type: 'major', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'truncated JSON falls back entirely',
    input: '{"type": "major", "summary": "It cut off mid-sen',
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'prose with no JSON at all',
    input: 'I think this was a minor session, honestly.',
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'empty string',
    input: '',
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'a JSON array, not an object',
    input: '["major", "summary"]',
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'JSON null',
    input: 'null',
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
  {
    name: 'undefined input',
    input: undefined,
    expect: { type: 'minor', summary: FALLBACK_SUMMARY },
  },
];

let failures = 0;

console.log('\nDefensive classification parsing — every path yields a valid session');

for (const { name, input, expect } of CASES) {
  const got = parseClassification(input);

  const ok = got.type === expect.type && got.summary === expect.summary;
  if (!ok) {
    failures += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        expected ${JSON.stringify(expect)}`);
    console.error(`        got      ${JSON.stringify(got)}`);
    continue;
  }

  // The invariant that actually matters: whatever comes back is storable.
  // `classification` has a CHECK constraint in the Supabase schema, so an
  // out-of-range value here becomes a write failure in Phase 4.
  if (got.type !== 'major' && got.type !== 'minor') {
    failures += 1;
    console.error(`  FAIL  ${name}: type "${got.type}" violates the check constraint`);
    continue;
  }
  if (typeof got.summary !== 'string' || got.summary.length === 0) {
    failures += 1;
    console.error(`  FAIL  ${name}: summary is not a usable string`);
    continue;
  }

  console.log(`  ok    ${name} -> ${got.type}`);
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.\n`);
  process.exit(1);
}

console.log('\nAll checks passed.\n');
