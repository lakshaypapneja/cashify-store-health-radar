#!/usr/bin/env node
/**
 * 2c-scrape-delhi-ncr-90d.mjs
 * Scrapes a true, chronological newest-first 90-day Google Maps review census
 * across ALL 60 verified operational Cashify stores in Delhi NCR (Delhi, Noida,
 * Gurugram, Ghaziabad, Faridabad) using Apify's compass/google-maps-reviews-scraper.
 *
 * Privacy: personalData=false on Apify + strips all reviewer PII on ingestion.
 * Resumable via checkpoint after every chunk.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || '2026-12-18';
const DAYS_WINDOW = Number(process.env.DAYS_WINDOW || 90);
const MAX_REVIEWS = Number(process.env.APIFY_MAX_REVIEWS || 250);
const CHUNK_SIZE = Number(process.env.APIFY_CHUNK_SIZE || 20);
const CONCURRENCY = Number(process.env.APIFY_CONCURRENCY || 2);
const MAX_CHUNKS = Number(process.env.MAX_CHUNKS || 999);
const MIN_BUDGET_USD = Number(process.env.APIFY_MIN_BUDGET_USD || 0.25);

const cutoffDateObj = new Date(Date.parse(`${SNAPSHOT_DATE}T00:00:00Z`) - DAYS_WINDOW * 24 * 60 * 60 * 1000);
const CUTOFF_DATE = cutoffDateObj.toISOString().slice(0, 10);

function getApifyTokens() {
  const raw = (process.env.APIFY_TOKENS || process.env.APIFY_TOKEN || '').trim().replace(/^["']|["']$/g, '');
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

async function getTokenInfo(token) {
  const [limRes, meRes] = await Promise.all([
    fetch(`https://api.apify.com/v2/users/me/limits?token=${encodeURIComponent(token)}`),
    fetch(`https://api.apify.com/v2/users/me?token=${encodeURIComponent(token)}`),
  ]);
  if (!limRes.ok || !meRes.ok) return { remaining: 0, used: 0, max: 0, plan: 'UNKNOWN' };
  const lim = await limRes.json();
  const me = await meRes.json();
  const max = lim.data?.limits?.maxMonthlyUsageUsd ?? 0;
  const used = lim.data?.current?.monthlyUsageUsd ?? 0;
  return { max, used, remaining: max - used, plan: me.data?.plan?.id || 'UNKNOWN' };
}

function makeReviewHash(storeCode, publishTime, rating, text) {
  return crypto
    .createHash('sha256')
    .update(`${storeCode}|${publishTime || ''}|${rating ?? ''}|${(text || '').slice(0, 100)}`)
    .digest('hex')
    .slice(0, 16);
}

function sanitizeApifyReview(r, fallbackStoreCode) {
  const storeCode = String(r.userData?.store_code || fallbackStoreCode || '').trim().toUpperCase();
  const publishedAt = r.publishedAtDate || r.publishAt || null;
  const rating = typeof r.stars === 'number' ? r.stars : (typeof r.rating === 'number' ? r.rating : null);
  const text = String(r.textTranslated || r.text || '').trim();
  const hasOwnerReply = Boolean(r.responseFromOwnerText && String(r.responseFromOwnerText).trim().length > 0);
  const ownerReplyAt = r.responseFromOwnerDate || null;
  return {
    review_hash: makeReviewHash(storeCode, publishedAt, rating, text),
    store_code: storeCode,
    place_id: r.placeId || null,
    rating,
    published_at: publishedAt,
    text,
    language: r.originalLanguage || r.translatedLanguage || null,
    has_owner_reply: hasOwnerReply,
    owner_reply_at: ownerReplyAt,
    source: `apify_${DAYS_WINDOW}d_newest`,
  };
}

async function runApifyChunk(token, chunk, chunkIdx, totalChunks) {
  const startUrls = chunk.map((s) => ({
    url: s.maps_url || s.canonical_maps_url || `https://www.google.com/maps/place/?q=place_id:${s.place_id}`,
    userData: { store_code: s.store_code },
  }));

  const input = {
    startUrls,
    maxReviews: MAX_REVIEWS,
    reviewsSort: 'newest',
    reviewsStartDate: CUTOFF_DATE,
    language: 'en',
    personalData: false,
  };

  const startRes = await fetch(
    `https://api.apify.com/v2/acts/compass~google-maps-reviews-scraper/runs?token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  if (!startRes.ok) {
    const errTxt = await startRes.text();
    throw new Error(`Apify start failed (HTTP ${startRes.status}): ${errTxt.slice(0, 200)}`);
  }
  const runData = (await startRes.json()).data;
  const runId = runData.id;
  const datasetId = runData.defaultDatasetId;

  const pollStart = Date.now();
  let status = runData.status;
  let usageUsd = 0;
  while (status === 'READY' || status === 'RUNNING') {
    if (Date.now() - pollStart > 15 * 60 * 1000) {
      throw new Error(`Chunk ${chunkIdx + 1} timed out after 15m (runId=${runId})`);
    }
    await new Promise((r) => setTimeout(r, 6000));
    const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`);
    if (!checkRes.ok) continue;
    const checkJson = await checkRes.json();
    status = checkJson.data?.status;
    usageUsd = checkJson.data?.usageTotalUsd || 0;
  }

  if (status !== 'SUCCEEDED') {
    throw new Error(`Chunk ${chunkIdx + 1} ended with status=${status} (runId=${runId})`);
  }

  const itemsRes = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?clean=true&format=json&token=${encodeURIComponent(token)}`
  );
  if (!itemsRes.ok) throw new Error(`Dataset download failed (HTTP ${itemsRes.status})`);
  const items = await itemsRes.json();

  const codeByUrl = new Map();
  const codeByCid = new Map();
  const codeByPlaceId = new Map();
  const getCid = (u) => (u ? String(u).match(/[?&]cid=(\d+)/i)?.[1] || null : null);
  for (const s of chunk) {
    for (const u of [s.maps_url, s.canonical_maps_url]) {
      if (u) {
        codeByUrl.set(u, s.store_code);
        const cid = getCid(u);
        if (cid) codeByCid.set(cid, s.store_code);
      }
    }
    if (s.place_id) codeByPlaceId.set(s.place_id, s.store_code);
  }

  const sanitized = [];
  const storeMetaUpdates = {};
  const countPerStore = {};
  for (const item of items) {
    const itemCid = item.cid || getCid(item.url) || getCid(item.searchPageUrl);
    const fallbackCode =
      item.userData?.store_code ||
      codeByPlaceId.get(item.placeId) ||
      codeByUrl.get(item.url) ||
      (itemCid ? codeByCid.get(String(itemCid)) : null) ||
      null;

    if (fallbackCode && (typeof item.totalScore === 'number' || typeof item.reviewsCount === 'number')) {
      storeMetaUpdates[fallbackCode] = {
        totalScore: item.totalScore ?? null,
        reviewsCount: item.reviewsCount ?? null,
        placeId: item.placeId || null,
      };
    }

    if (item.error) continue;
    const clean = sanitizeApifyReview(item, fallbackCode);
    if (clean.store_code && clean.rating != null) {
      sanitized.push(clean);
      countPerStore[clean.store_code] = (countPerStore[clean.store_code] || 0) + 1;
    }
  }

  const hitCap = Object.values(countPerStore).filter((n) => n >= MAX_REVIEWS).length;
  console.log(`  [chunk ${chunkIdx + 1}/${totalChunks}] SUCCEEDED — ${chunk.length} stores -> ${sanitized.length} reviews (hit ${MAX_REVIEWS}-cap: ${hitCap}, compute ~$${usageUsd.toFixed(4)})`);
  return {
    runId,
    storeCodes: chunk.map((s) => s.store_code),
    reviews: sanitized,
    storeMetaUpdates,
  };
}

async function main() {
  const tokens = getApifyTokens();
  const tokenInfos = [];
  for (let i = 0; i < tokens.length; i++) {
    const info = await getTokenInfo(tokens[i]);
    console.log(`  Token #${i + 1}: plan=${info.plan} | $${info.used.toFixed(2)} / $${info.max.toFixed(2)} ($${info.remaining.toFixed(2)} remaining)`);
    tokenInfos.push({ token: tokens[i], ...info });
  }
  const chosen = tokenInfos
    .filter((t) => t.plan !== 'CUSTOM' && t.remaining >= MIN_BUDGET_USD)
    .sort((a, b) => b.remaining - a.remaining)[0];

  if (!chosen) {
    console.error('Error: No public-actor-capable Apify token with sufficient credit.');
    process.exit(1);
  }
  const chosenToken = chosen.token;

  const enrichedPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stores-enriched-latest.json'), 'utf8'));
  const ncrStores = (enrichedPayload.stores || [])
    .filter((s) => s.metro_cluster === 'Delhi NCR' && s.is_cashify_verified && s.business_status === 'OPERATIONAL' && (s.google_review_count || 0) > 0)
    .sort((a, b) => (b.google_review_count || 0) - (a.google_review_count || 0));

  const checkpointPath = path.join(SNAPSHOTS_DIR, `.checkpoint-delhi-ncr-${DAYS_WINDOW}d-${SNAPSHOT_DATE}.json`);
  let checkpoint = { completed_store_codes: [], reviews: [], store_meta_updates: {} };
  if (fs.existsSync(checkpointPath)) {
    checkpoint = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
    console.log(`[2c-scrape-delhi-ncr] Resuming checkpoint: ${checkpoint.completed_store_codes.length}/${ncrStores.length} stores, ${checkpoint.reviews.length} reviews.`);
  }

  const doneSet = new Set(checkpoint.completed_store_codes);
  const todo = ncrStores.filter((s) => !doneSet.has(s.store_code));

  const chunks = [];
  for (let i = 0; i < todo.length; i += CHUNK_SIZE) {
    chunks.push(todo.slice(i, i + CHUNK_SIZE));
  }
  const activeChunks = chunks.slice(0, MAX_CHUNKS);
  console.log(`[2c-scrape-delhi-ncr] Scraping newest reviews since ${CUTOFF_DATE} (${DAYS_WINDOW}d, max ${MAX_REVIEWS}/store) for ${activeChunks.reduce((a, c) => a + c.length, 0)} / ${todo.length} remaining Delhi NCR stores (${activeChunks.length} chunk(s), concurrency=${CONCURRENCY})...`);

  let cursor = 0;
  let stopForBudget = false;

  async function worker() {
    while (cursor < activeChunks.length && !stopForBudget) {
      const myIdx = cursor++;
      const chunk = activeChunks[myIdx];
      if (myIdx >= CONCURRENCY) {
        const b = await getTokenInfo(chosenToken);
        console.log(`  [budget check] $${b.used.toFixed(2)} used / $${b.max.toFixed(2)} max ($${b.remaining.toFixed(2)} remaining)`);
        if (b.remaining < MIN_BUDGET_USD) {
          console.warn(`  [budget guard] Remaining credit < $${MIN_BUDGET_USD}. Stopping cleanly.`);
          stopForBudget = true;
          return;
        }
      }
      try {
        const res = await runApifyChunk(chosenToken, chunk, myIdx, activeChunks.length);
        checkpoint.completed_store_codes.push(...res.storeCodes);
        checkpoint.reviews.push(...res.reviews);
        Object.assign(checkpoint.store_meta_updates, res.storeMetaUpdates);
        fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));
      } catch (err) {
        console.warn(`  [warn] Chunk ${myIdx + 1} failed: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, activeChunks.length)) }, () => worker()));

  // Deduplicate & enforce exact window [CUTOFF_DATE, SNAPSHOT_DATE]
  const seen = new Set();
  const deduped = [];
  for (const r of checkpoint.reviews) {
    const dStr = r.published_at ? String(r.published_at).slice(0, 10) : null;
    if (dStr && (dStr < CUTOFF_DATE || dStr > SNAPSHOT_DATE)) continue;
    if (!seen.has(r.review_hash)) {
      seen.add(r.review_hash);
      deduped.push(r);
    }
  }

  const finalBudget = await getTokenInfo(chosenToken);
  const completedUnique = [...new Set(checkpoint.completed_store_codes)];
  const countByStore = {};
  for (const r of deduped) countByStore[r.store_code] = (countByStore[r.store_code] || 0) + 1;
  const storesAtCap = Object.values(countByStore).filter((n) => n >= MAX_REVIEWS).length;

  const payload = {
    meta: {
      scope: 'Delhi NCR',
      snapshot_date: SNAPSHOT_DATE,
      days_window: DAYS_WINDOW,
      cutoff_date: CUTOFF_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Apify compass/google-maps-reviews-scraper (reviewsSort=newest, personalData=false)',
      max_reviews_per_store: MAX_REVIEWS,
      target_stores: ncrStores.length,
      completed_stores: completedUnique.length,
      stores_at_cap: storesAtCap,
      total_reviews: deduped.length,
      apify_usd_used_total: Number(finalBudget.used.toFixed(2)),
      apify_usd_remaining: Number(finalBudget.remaining.toFixed(2)),
      stopped_for_budget: stopForBudget,
    },
    completed_store_codes: completedUnique,
    store_meta_updates: checkpoint.store_meta_updates,
    reviews: deduped,
  };

  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `reviews-delhi-ncr-${DAYS_WINDOW}d-${SNAPSHOT_DATE}.json`), JSON.stringify(payload));
  fs.writeFileSync(path.join(DATA_DIR, 'reviews-delhi-ncr-latest.json'), JSON.stringify(payload));

  if (!stopForBudget && completedUnique.length >= ncrStores.length && fs.existsSync(checkpointPath)) {
    fs.unlinkSync(checkpointPath);
  }

  console.log(`\n[2c-scrape-delhi-ncr] SUMMARY:`);
  console.log(`  - Completed Delhi NCR stores: ${completedUnique.length} / ${ncrStores.length}`);
  console.log(`  - Total reviews (${DAYS_WINDOW}d):      ${deduped.length} (stores at ${MAX_REVIEWS}-cap: ${storesAtCap})`);
  console.log(`  - Apify balance:              $${finalBudget.used.toFixed(2)} used / $${finalBudget.max.toFixed(2)} max ($${finalBudget.remaining.toFixed(2)} remaining)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
