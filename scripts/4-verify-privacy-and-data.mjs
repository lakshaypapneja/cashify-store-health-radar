#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits Cashify Delhi NCR Census JSON outputs & pre-rendered index.html for:
 *  - Zero reviewer PII or store phone numbers
 *  - Full 60/60 Delhi NCR store coverage & uncapped review integrity
 *  - Stable weekly volume across complete 7-day weeks (no cap artefact)
 *  - Strict n >= 20 confidence floor before flagging Critical / Falling Fastest
 *  - Zero 1-store format noise
 *  - Pre-rendered HTML contains zero "Loading…" or placeholder dashes in KPI tiles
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
  console.log('[4-verify-privacy-and-data] Auditing Cashify Delhi NCR Census outputs...');

  for (const f of ['reviews-delhi-ncr-latest.json', 'dashboard-data.json']) {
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
  const hasLoadingFlash = /id="(pull-date|meta-stores|meta-reviews|kpi-[^"]+|scope-headline)"[^>]*>\s*(—|Loading…)\s*</i.test(html);

  const checks = [
    ['all 60 Delhi NCR stores present', dash.stores.length === 60 && dash.meta.total_stores === 60],
    ['>= 55 of 60 stores have scraped reviews', dash.meta.stores_with_90d_reviews >= 55],
    ['total scraped reviews > 2500', dash.meta.total_90d_reviews > 2500],
    ['stores hitting 250-review cap == 0', dash.meta.stores_at_cap === 0],
    [`complete 7-day weekly bars stable (ratio ${wkRatio.toFixed(2)}x < 2.2x)`, dash.weekly_trend.length >= 6 && wkRatio < 2.2],
    [`falling_fastest all meet n >= ${minFloor} confidence floor`, fallingUnderMin === 0],
    [`zero critical stores below n >= ${minFloor} floor`, criticalUnderMin === 0],
    ['falling_fastest has zero 4-star or 5-star quotes', fallingHighQuotes === 0],
    ['zero 1-store formats (Retail Store vs Metro Kiosk only)', !singleStoreFormat && dash.format_breakdown.length === 2],
    ['index.html pre-rendered (zero Loading… or dash placeholders)', !hasLoadingFlash],
    ['zero privacy violations across all JSON files', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll Cashify Delhi NCR Census integrity, stability & zero-PII checks passed.');
}

main();
