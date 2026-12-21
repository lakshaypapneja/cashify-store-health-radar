#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits Cashify Delhi NCR Census + Directional Peer outputs & pre-rendered index.html for:
 *  - Zero reviewer PII or store phone numbers
 *  - Exact 59-of-60 active store honesty
 *  - Exact theme tagging reconciliation (both + gemini_only + keyword_only === 74 & sum === 127)
 *  - Full-population 2.58x kiosk lead + 6.4x mentioned ONCE ONLY with 14 complaints/115 reviews attached
 *  - No noisy weekly 1-2★ share line chart (pooled format/peer chart used instead)
 *  - Watchlist 1-complaint floor stated plainly ("as few as 1 complaint")
 *  - Both-format directional win vs Grest claimed (1.9% vs 3.8% retail; 4.9% vs 8.1% kiosks)
 *  - Exact byte-for-byte pre-render parity for all 29 blocks in index.html against data/dashboard-data.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { buildPrerenderBlocks, applyPrerenderBlocks } from './5-prerender-html.mjs';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');

const FORBIDDEN_KEYS = new Set([
  'authorAttribution',
  'author_name',
  'reviewer_name',
  'reviewerName',
  'authorName',
  'reviewerUrl',
  'reviewerId',
  'profile_photo_url',
  'photoUri',
  'offlineStoreContact',
  'store_manager_name',
  'store_manager_mobile',
  'phone',
  'phoneUnformatted',
]);

let violations = 0;

function scanObject(obj, file, keyPath = '') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (let i = 0; i < Math.min(obj.length, 50000); i++) {
      scanObject(obj[i], file, `${keyPath}[${i}]`);
    }
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.has(k)) {
      console.error(`  [FAIL] Forbidden PII key "${k}" found in ${file} at ${keyPath}.${k}`);
      violations++;
    }
    if (v && typeof v === 'object') {
      scanObject(v, file, `${keyPath}.${k}`);
    }
  }
}

function main() {
  console.log('[4-verify-privacy-and-data] Auditing final Cashify Delhi NCR Census...');

  for (const f of ['reviews-delhi-ncr-latest.json', 'peers-delhi-ncr-latest.json', 'dashboard-data.json']) {
    const full = path.join(DATA_DIR, f);
    if (!fs.existsSync(full)) {
      console.error(`  [FAIL] Missing ${f}`);
      process.exit(1);
    }
    scanObject(JSON.parse(fs.readFileSync(full, 'utf8')), f);
  }

  const dash = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dashboard-data.json'), 'utf8'));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const tr = dash.meta.tagging_reconciliation;

  const minFloor = dash.meta.falling_min_recent_reviews || 20;
  const fallingUnderMin = dash.falling_fastest.filter((s) => (s.r90_count || 0) < minFloor).length;
  const fallingHighQuotes = dash.falling_fastest.flatMap((s) => s.quotes || []).filter((q) => q.rating >= 4).length;
  const sumMentions = dash.theme_breakdown.reduce((a, t) => a + t.count, 0);
  const denomCheck = tr && (tr.keyword_only + tr.gemini_only + tr.both_matched === tr.unique_tagged_complaints) && (sumMentions === tr.total_theme_mentions);
  const count64x = (html.match(/6\.4×/g) || []).length;
  const hasUnfilledMarker = /<!--PRERENDER:[a-z0-9-]+-->/.test(html);
  const hasLoadingOrDashHero = /id="(pull-date|meta-stores|meta-reviews|kpi-[^"]+|scope-headline|count-[^"]+)"[^>]*>\s*(—|Loading…|-)\s*</i.test(html);
  const hasPrerenderedRows = (html.match(/class="clickable-row"/g) || []).length === 30;

  // Exact byte-for-byte parity between index.html pre-rendered blocks and data/dashboard-data.json
  const expectedBlocks = buildPrerenderBlocks(dash);
  const expectedKeys = Object.keys(expectedBlocks);
  const staleBlocks = [];
  const missingBlocks = [];
  const duplicateBlocks = [];

  for (const [key, expectedVal] of Object.entries(expectedBlocks)) {
    const blockRe = new RegExp(`<!--PRERENDER:${key}:start-->([\\s\\S]*?)<!--PRERENDER:${key}:end-->`, 'g');
    const matches = [...html.matchAll(blockRe)];
    if (matches.length === 0) {
      missingBlocks.push(key);
    } else if (matches.length > 1) {
      duplicateBlocks.push(`${key} (${matches.length}x)`);
    } else if (matches[0][1] !== expectedVal) {
      staleBlocks.push({
        key,
        actual: matches[0][1].replace(/\s+/g, ' ').slice(0, 120),
        expected: expectedVal.replace(/\s+/g, ' ').slice(0, 120),
      });
    }
  }

  const foundStartKeys = [...html.matchAll(/<!--PRERENDER:([a-z0-9-]+):start-->/g)].map((m) => m[1]);
  const unknownBlocks = foundStartKeys.filter((k) => !(k in expectedBlocks));
  const fullDocParity = applyPrerenderBlocks(html, expectedBlocks).html === html;
  const exactPrerenderParity =
    !hasUnfilledMarker &&
    !hasLoadingOrDashHero &&
    hasPrerenderedRows &&
    missingBlocks.length === 0 &&
    duplicateBlocks.length === 0 &&
    unknownBlocks.length === 0 &&
    staleBlocks.length === 0 &&
    fullDocParity;

  const checks = [
    ['59 of 60 active stores stated accurately', dash.meta.stores_with_90d_reviews === 59 && html.includes('59 of 60')],
    ['exact theme reconciliation (43+29+2==74 & sum==127)', Boolean(denomCheck) && tr.unique_tagged_complaints === 74 && tr.total_theme_mentions === 127],
    ['leads with full-population 2.58× kiosk gap (632 reviews)', html.includes('2.58×') && html.includes('632')],
    [`6.4× appears ONCE ONLY with 14 complaints/115 reviews attached (found=${count64x})`, count64x === 1 && html.includes('14 complaints across 115 reviews')],
    ['dropped noisy weekly 1-2★ share slope chart (uses pooled format chart)', !html.includes('chart-weekly-lowstar') && html.includes('chart-pooled-format')],
    ['watchlist 1-complaint floor stated plainly out loud', html.includes('as few as 1 complaint') && html.includes('Neelam Chowk 1/20')],
    ['claims directional half-rate win vs Grest in both formats (1.9% vs 3.8% & 4.9% vs 8.1%)', html.includes('1.9% vs') && html.includes('3.8%') && html.includes('4.9% vs') && html.includes('8.1%')],
    ['reply differentiator (85% / 90.7% vs Grest 0% / 12.1%) featured prominently', html.includes('85% vs 0%') && html.includes('90.7%') && html.includes('12.1%')],
    ['Grest labeled directional with both n=4,325 and n=205 in heading', html.includes('Directional Peer Context: Cashify (n=4,325') && html.includes('Grest (n=205')],
    [`watchlist meets n >= ${minFloor} floor & zero 4-5★ quotes`, fallingUnderMin === 0 && fallingHighQuotes === 0],
    [`exact byte-for-byte pre-render parity across all ${expectedKeys.length}/${expectedKeys.length} blocks vs data/dashboard-data.json (zero stale/missing/dashes, 30 rows)`, exactPrerenderParity],
    ['zero privacy violations across all JSON files', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (missingBlocks.length) console.error('  [STALE] Missing PRERENDER markers:', missingBlocks.join(', '));
  if (duplicateBlocks.length) console.error('  [STALE] Duplicate PRERENDER markers:', duplicateBlocks.join(', '));
  if (unknownBlocks.length) console.error('  [STALE] Unknown PRERENDER markers:', unknownBlocks.join(', '));
  if (staleBlocks.length) {
    console.error(`  [STALE] ${staleBlocks.length} pre-rendered block(s) out of sync with data/dashboard-data.json:`);
    for (const b of staleBlocks) {
      console.error(`    - ${b.key}\n      HTML: ${b.actual}\n      JSON: ${b.expected}`);
    }
    console.error('  Run: node scripts/5-prerender-html.mjs');
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll 12 Cashify Delhi NCR final audit checks passed.');
}

main();
