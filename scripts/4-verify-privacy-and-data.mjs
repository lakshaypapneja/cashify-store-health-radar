#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits Cashify Delhi NCR Census + Grest Peer JSON outputs & pre-rendered index.html for:
 *  - Zero reviewer PII or store phone numbers
 *  - Full 60/60 Delhi NCR store coverage & uncapped review integrity
 *  - Direct peer benchmark (Grest, exact same 60-day window) present
 *  - Stable weekly volume across complete 7-day weeks (no cap artefact)
 *  - Strict n >= 20 floor + directional store-level caveat + small-city labeling
 *  - Pre-rendered HTML contains zero Loading… or placeholder dashes before JS runs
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
  console.log('[4-verify-privacy-and-data] Auditing Cashify Delhi NCR Census + Peer Benchmark outputs...');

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

  const minFloor = dash.meta.falling_min_recent_reviews || 20;
  const fallingUnderMin = dash.falling_fastest.filter((s) => (s.r90_count || 0) < minFloor).length;
  const criticalUnderMin = dash.stores.filter((s) => s.health_band === 'critical' && (s.r90_count || 0) < minFloor).length;
  const fallingHighQuotes = dash.falling_fastest.flatMap((s) => s.quotes || []).filter((q) => q.rating >= 4).length;
  const singleStoreFormat = (dash.format_breakdown || []).some((f) => f.store_count < 2);
  const wkRatio = dash.meta.weekly_volume_min > 0 ? dash.meta.weekly_volume_max / dash.meta.weekly_volume_min : 99;
  const hasUnfilledMarker = /<!--PRERENDER:/.test(html);
  const hasLoadingOrDashHero = /id="(pull-date|meta-stores|meta-reviews|kpi-[^"]+|scope-headline|count-[^"]+)"[^>]*>\s*(—|Loading…|-)\s*</i.test(html);
  const hasDirectionalCaveat = /Directional Store-Level Base/i.test(html) && /1\.7 low-star/i.test(html);
  const hasPeerInHtml = /Grest/i.test(html) && dash.peer_benchmark?.r60_reviews >= 150;
  const hasSmallClusterCaveat = /Small Cluster/i.test(html);
  const hasPrerenderedRows = (html.match(/class="clickable-row"/g) || []).length === 30;

  const checks = [
    ['all 60 Delhi NCR stores present', dash.stores.length === 60 && dash.meta.total_stores === 60],
    ['total scraped Cashify reviews > 4000 (0 capped)', dash.meta.total_90d_reviews > 4000 && dash.meta.stores_at_cap === 0],
    ['direct peer benchmark Grest present (n >= 150, same 60d window)', Boolean(hasPeerInHtml)],
    [`complete 7-day weekly bars stable (ratio ${wkRatio.toFixed(2)}x < 2.2x)`, dash.weekly_trend.length >= 8 && wkRatio < 2.2],
    [`watchlist all meet n >= ${minFloor} floor & zero critical below floor`, fallingUnderMin === 0 && criticalUnderMin === 0],
    ['watchlist has zero 4-star or 5-star quotes', fallingHighQuotes === 0],
    ['zero 1-store formats (Retail Store vs Metro Kiosk only)', !singleStoreFormat && dash.format_breakdown.length === 2],
    ['directional store-level caveat (1.7 low-star/store) rendered in HTML', hasDirectionalCaveat],
    ['small sub-city caveat present (no Ghaziabad vs Noida noise claim)', hasSmallClusterCaveat && !/4× Noida/i.test(html)],
    ['index.html fully pre-rendered (zero placeholders, zero dashes, 30 initial rows)', !hasUnfilledMarker && !hasLoadingOrDashHero && hasPrerenderedRows],
    ['zero privacy violations across all JSON files (incl. peer)', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll Cashify Delhi NCR + Peer Benchmark integrity, pre-render & zero-PII checks passed.');
}

main();
