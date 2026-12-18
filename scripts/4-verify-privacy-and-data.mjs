#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits Cashify Store Health Radar JSON outputs for zero reviewer PII,
 * zero store contact phone PII, and strict metric integrity.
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
  console.log('[4-verify-privacy-and-data] Auditing Cashify Store Health Radar JSON outputs...');

  for (const f of ['stores-latest.json', 'stores-enriched-latest.json', 'reviews-90d-latest.json', 'dashboard-data.json']) {
    const full = path.join(DATA_DIR, f);
    if (!fs.existsSync(full)) {
      console.error(`  [FAIL] Missing ${f}`);
      process.exit(1);
    }
    scanObject(JSON.parse(fs.readFileSync(full, 'utf8')), f);
  }

  const dash = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dashboard-data.json'), 'utf8'));
  const zeroReviewStores = dash.stores.filter((s) => !s.review_count || s.review_count <= 0).length;
  const fallingMin = dash.meta.falling_min_recent_reviews || 8;
  const fallingUnderMin = dash.falling_fastest.filter((s) => (s.r90_count || 0) < fallingMin).length;
  const fallingHighQuotes = dash.falling_fastest.flatMap((s) => s.quotes || []).filter((q) => q.rating >= 4).length;
  const zeroLowStarWithTheme = dash.stores.filter((s) => s.low_star_share === 0 && s.top_theme != null).length;

  const checks = [
    ['active Cashify stores >= 250', dash.stores.length >= 250 && dash.meta.total_stores === dash.stores.length],
    ['total_90d_reviews > 1000', dash.meta.total_90d_reviews > 1000],
    ['zero-review stores excluded', zeroReviewStores === 0],
    ['metros populated (incl. Delhi NCR)', dash.metros.some((m) => m.metro === 'Delhi NCR')],
    ['falling_fastest > 0 and <= 50', dash.falling_fastest.length > 0 && dash.falling_fastest.length <= 50],
    [`falling_fastest all have >= ${fallingMin} 90d reviews`, fallingUnderMin === 0],
    ['falling_fastest has zero 4-star or 5-star quotes', fallingHighQuotes === 0],
    ['zero 1-2 star share stores hide top_theme', zeroLowStarWithTheme === 0],
    ['themes == 8', dash.themes.length === 8],
    ['snapshot_date present', /^\d{4}-\d{2}-\d{2}$/.test(dash.meta.snapshot_date)],
    ['zero privacy violations across all JSON files', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll Cashify Store Health Radar privacy & integrity checks passed.');
}

main();
