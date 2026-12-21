#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits Cashify Delhi NCR Census + Directional Peer JSON outputs & pre-rendered index.html for:
 *  - Zero reviewer PII or store phone numbers
 *  - Exact 59-of-60 active store honesty
 *  - Exact theme tagging reconciliation (both + gemini_only + keyword_only === unique_tagged_complaints,
 *    sum(theme_breakdown.count) === total_theme_mentions)
 *  - Kiosk-first narrative & reply-discipline differentiator (85% / 90.7% vs Grest 0% / 12.1%)
 *  - Directional Grest framing with both n=4,325 and n=205 in heading (zero "Head-to-Head Scorecard")
 *  - Stable weekly volume across 8 complete 7-day weeks
 *  - Pre-rendered HTML contains zero placeholders or dashes before JS runs
 */

import fs from 'node:fs';
import path from 'node:path';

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
  console.log('[4-verify-privacy-and-data] Auditing Cashify Delhi NCR Census + Reconciliation + Pre-Render...');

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
  const criticalUnderMin = dash.stores.filter((s) => s.health_band === 'critical' && (s.r90_count || 0) < minFloor).length;
  const fallingHighQuotes = dash.falling_fastest.flatMap((s) => s.quotes || []).filter((q) => q.rating >= 4).length;
  const singleStoreFormat = (dash.format_breakdown || []).some((f) => f.store_count < 2);
  const wkRatio = dash.meta.weekly_volume_min > 0 ? dash.meta.weekly_volume_max / dash.meta.weekly_volume_min : 99;
  const sumMentions = dash.theme_breakdown.reduce((a, t) => a + t.count, 0);
  const denomCheck = tr && (tr.keyword_only + tr.gemini_only + tr.both_matched === tr.unique_tagged_complaints) && (sumMentions === tr.total_theme_mentions);
  const hasUnfilledMarker = /<!--PRERENDER:/.test(html);
  const hasLoadingOrDashHero = /id="(pull-date|meta-stores|meta-reviews|kpi-[^"]+|scope-headline|count-[^"]+)"[^>]*>\s*(—|Loading…|-)\s*</i.test(html);
  const hasPrerenderedRows = (html.match(/class="clickable-row"/g) || []).length === 30;

  const checks = [
    ['59 of 60 Delhi NCR stores with 60d reviews stated accurately', dash.meta.stores_with_90d_reviews === 59 && html.includes('59 of 60')],
    ['exact theme reconciliation (both+gemini_only+kw_only==74 & sum==127)', Boolean(denomCheck) && tr.unique_tagged_complaints === 74 && tr.total_theme_mentions === 127],
    ['leads with Metro Kiosk 2.58× gap & 12.2% pooled low-sample kiosks', html.includes('2.58×') && html.includes('12.2%')],
    ['reply differentiator (85% / 90.7% vs Grest 0% / 12.1%) paired with kiosks', html.includes('85% vs 0%') && html.includes('90.7%') && html.includes('12.1%')],
    ['Grest labeled directional with both n=4,325 and n=205 in heading (no Head-to-Head)', html.includes('Directional Peer Context: Cashify (n=4,325') && html.includes('Grest (n=205') && !/Head-to-Head Scorecard/i.test(html)],
    [`complete 7-day weekly bars stable (ratio ${wkRatio.toFixed(2)}x < 2.2x)`, dash.weekly_trend.length >= 8 && wkRatio < 2.2],
    [`watchlist all meet n >= ${minFloor} floor & zero critical below floor`, fallingUnderMin === 0 && criticalUnderMin === 0],
    ['watchlist has zero 4-star or 5-star quotes', fallingHighQuotes === 0],
    ['zero 1-store formats (Retail Store vs Metro Kiosk only)', !singleStoreFormat && dash.format_breakdown.length === 2],
    ['directional store-level caveat & small sub-city caveat present', html.includes('1.7 low-star reviews per store') && html.includes('Small Cluster')],
    ['index.html fully pre-rendered (zero placeholders, zero dashes, 30 initial rows)', !hasUnfilledMarker && !hasLoadingOrDashHero && hasPrerenderedRows],
    ['zero privacy violations across all JSON files', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll 12 Cashify Delhi NCR reconciliation, narrative, pre-render & zero-PII checks passed.');
}

main();
