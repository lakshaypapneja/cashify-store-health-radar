#!/usr/bin/env node
/**
 * 2b-scrape-apify-90d.mjs
 * Scrapes chronological newest-first Google Maps reviews from the last 90 days
 * across ALL verified operational Cashify India stores using Apify's
 * compass/google-maps-reviews-scraper (reviewsSort="newest", personalData=false).
 *
 * Privacy: Sets personalData=false on Apify AND strips all reviewer-identifying fields
 * immediately upon ingestion. Never stores reviewer names, profile URLs, or avatars.
 *
 * Cost-safe & Resumable:
 *  - Checkpoints after every chunk to data/snapshots/.checkpoint-apify-90d-YYYY-MM-DD.json
 *  - Supports --topup mode to deepen high-volume stores that hit the Pass-1 cap
 *  - Checks Apify credit budget before launching chunks and stops cleanly at MIN_BUDGET_USD
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const args = process.argv.slice(2);
const IS_TOPUP = args.includes('--topup');

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const MAX_REVIEWS = Number(process.env.APIFY_MAX_REVIEWS || (IS_TOPUP ? 40 : 12));
const CHUNK_SIZE = Number(process.env.APIFY_CHUNK_SIZE || (IS_TOPUP ? 35 : 68));
const CONCURRENCY = Number(process.env.APIFY_CONCURRENCY || 2);
const MIN_BUDGET_USD = Number(process.env.APIFY_MIN_BUDGET_USD || 0.12);

// Exact 90-day cutoff date (YYYY-MM-DD)
const cutoffDateObj = new Date(Date.parse(`${SNAPSHOT_DATE}T00:00:00Z`) - 90 * 24 * 60 * 60 * 1000);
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
  const plan = me.data?.plan?.id || 'UNKNOWN';
  return { max, used, remaining: max - used, plan };
}

function makeReviewHash(storeCode, publishTime, rating, text) {
  const h = crypto.createHash('sha256');
  h.update(`${storeCode}|${publishTime || ''}|${rating ?? ''}|${(text || '').slice(0, 100)}`);
  return h.digest('hex').slice(0, 16);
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
    source: 'apify_90d_newest',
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
  if (!itemsRes.ok) {
    throw new Error(`Failed to download dataset ${datasetId} (HTTP ${itemsRes.status})`);
  }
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
    }
  }

  console.log(`  [chunk ${chunkIdx + 1}/${totalChunks}] SUCCEEDED — ${chunk.length} stores -> ${sanitized.length} newest 90d reviews (compute ~$${usageUsd.toFixed(4)})`);
  return {
    runId,
    storeCodes: chunk.map((s) => s.store_code),
    reviews: sanitized,
    storeMetaUpdates,
  };
}

async function main() {
  const tokens = getApifyTokens();
  if (!tokens.length) {
    console.error('Error: APIFY_TOKENS required in .env');
    process.exit(1);
  }

  // Prefer non-CUSTOM plans that can run public Actors (FREE / STARTER / SCALE / etc.)
  const tokenInfos = [];
  for (let i = 0; i < tokens.length; i++) {
    const info = await getTokenInfo(tokens[i]);
    console.log(`  Token #${i + 1}: plan=${info.plan} | $${info.used.toFixed(2)} / $${info.max.toFixed(2)} ($${info.remaining.toFixed(2)} remaining)`);
    tokenInfos.push({ token: tokens[i], ...info });
  }
  const publicCapable = tokenInfos.filter((t) => t.plan !== 'CUSTOM' && t.remaining >= MIN_BUDGET_USD);
  const chosen = publicCapable.sort((a, b) => b.remaining - a.remaining)[0];

  if (!chosen) {
    console.error(`Error: No public-actor-capable Apify token with >= $${MIN_BUDGET_USD} remaining.`);
    process.exit(1);
  }
  const chosenToken = chosen.token;

  const enrichedPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stores-enriched-latest.json'), 'utf8'));
  const allVerifiedStores = (enrichedPayload.stores || []).filter(
    (s) => s.is_cashify_verified && s.business_status === 'OPERATIONAL' && (s.google_review_count || 0) > 0
  );

  // Order metros first (Delhi NCR, Bengaluru, Mumbai MMR, Kolkata, Chennai, Hyderabad, Pune)
  const priorityMetros = new Map([
    ['Delhi NCR', 1],
    ['Bengaluru', 2],
    ['Mumbai MMR', 3],
    ['Kolkata', 4],
    ['Chennai', 5],
    ['Hyderabad', 6],
    ['Pune', 7],
  ]);
  allVerifiedStores.sort((a, b) => {
    const pa = priorityMetros.get(a.metro_cluster) || 99;
    const pb = priorityMetros.get(b.metro_cluster) || 99;
    if (pa !== pb) return pa - pb;
    return (b.google_review_count || 0) - (a.google_review_count || 0);
  });

  const latestReviewsPath = path.join(DATA_DIR, 'reviews-90d-latest.json');
  const checkpointPath = path.join(SNAPSHOTS_DIR, `.checkpoint-apify-90d-${SNAPSHOT_DATE}.json`);

  let checkpoint = { completed_store_codes: [], reviews: [], store_meta_updates: {} };
  if (IS_TOPUP && fs.existsSync(latestReviewsPath)) {
    const prev = JSON.parse(fs.readFileSync(latestReviewsPath, 'utf8'));
    checkpoint.reviews = prev.reviews || [];
    checkpoint.store_meta_updates = prev.store_meta_updates || {};
    checkpoint.completed_store_codes = prev.completed_store_codes || [];
  } else if (fs.existsSync(checkpointPath)) {
    try {
      checkpoint = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
      console.log(`[2b-scrape-apify-90d] Resuming checkpoint: ${checkpoint.completed_store_codes.length} stores done, ${checkpoint.reviews.length} reviews.`);
    } catch {
      checkpoint = { completed_store_codes: [], reviews: [], store_meta_updates: {} };
    }
  }

  let todo;
  if (IS_TOPUP) {
    // Count reviews per store from Pass 1 and pick stores that hit the Pass-1 cap (>= 12)
    const countByStore = {};
    for (const r of checkpoint.reviews) {
      countByStore[r.store_code] = (countByStore[r.store_code] || 0) + 1;
    }
    const prevCap = Number(process.env.PREV_CAP || 12);
    const maxTopupStores = Number(process.env.MAX_TOPUP_STORES || 70);
    todo = allVerifiedStores
      .filter((s) => (countByStore[s.store_code] || 0) >= prevCap && (countByStore[s.store_code] || 0) < MAX_REVIEWS)
      .slice(0, maxTopupStores);
    console.log(`[2b-scrape-apify-90d] TOP-UP MODE: Deepening ${todo.length} stores that hit >=${prevCap} reviews up to max ${MAX_REVIEWS}/store...`);
  } else {
    const doneSet = new Set(checkpoint.completed_store_codes);
    todo = allVerifiedStores.filter((s) => !doneSet.has(s.store_code));
    console.log(`[2b-scrape-apify-90d] Scraping newest reviews since ${CUTOFF_DATE} (max ${MAX_REVIEWS}/store) for ${todo.length}/${allVerifiedStores.length} Cashify India stores...`);
  }

  const chunks = [];
  for (let i = 0; i < todo.length; i += CHUNK_SIZE) {
    chunks.push(todo.slice(i, i + CHUNK_SIZE));
  }
  console.log(`  Chunks: ${chunks.length} (size=${CHUNK_SIZE}, concurrency=${CONCURRENCY})`);

  let chunkCursor = 0;
  let stopForBudget = false;

  function saveCheckpoint() {
    fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));
  }

  async function worker() {
    while (chunkCursor < chunks.length && !stopForBudget) {
      const myIdx = chunkCursor++;
      const chunk = chunks[myIdx];

      // Always check remaining budget before each chunk after the first batch
      if (myIdx >= CONCURRENCY) {
        const b = await getTokenInfo(chosenToken);
        console.log(`  [budget check] $${b.used.toFixed(2)} used / $${b.max.toFixed(2)} max ($${b.remaining.toFixed(2)} remaining)`);
        if (b.remaining < MIN_BUDGET_USD) {
          console.warn(`  [budget guard] Remaining credit ($${b.remaining.toFixed(2)}) < $${MIN_BUDGET_USD}. Stopping cleanly.`);
          stopForBudget = true;
          return;
        }
      }

      try {
        const result = await runApifyChunk(chosenToken, chunk, myIdx, chunks.length);
        checkpoint.completed_store_codes.push(...result.storeCodes);
        checkpoint.reviews.push(...result.reviews);
        Object.assign(checkpoint.store_meta_updates, result.storeMetaUpdates);
        saveCheckpoint();
      } catch (err) {
        console.warn(`  [warn] Chunk ${myIdx + 1} failed: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, chunks.length)) }, () => worker()));

  // Deduplicate reviews by review_hash and enforce exact 90-day cutoff
  const seen = new Set();
  const dedupedReviews = [];
  for (const r of checkpoint.reviews) {
    if (r.published_at && String(r.published_at).slice(0, 10) < CUTOFF_DATE) continue;
    if (!seen.has(r.review_hash)) {
      seen.add(r.review_hash);
      dedupedReviews.push(r);
    }
  }

  const finalBudget = await getTokenInfo(chosenToken);
  const completedUnique = [...new Set(checkpoint.completed_store_codes)];
  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Apify compass/google-maps-reviews-scraper (reviewsSort=newest, personalData=false)',
      cutoff_date: CUTOFF_DATE,
      max_reviews_per_store: MAX_REVIEWS,
      target_stores: allVerifiedStores.length,
      completed_stores: completedUnique.length,
      total_90d_reviews: dedupedReviews.length,
      apify_usd_used_total: Number(finalBudget.used.toFixed(2)),
      apify_usd_remaining: Number(finalBudget.remaining.toFixed(2)),
      stopped_for_budget: stopForBudget,
    },
    completed_store_codes: completedUnique,
    store_meta_updates: checkpoint.store_meta_updates,
    reviews: dedupedReviews,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `reviews-90d-${SNAPSHOT_DATE}.json`);
  fs.writeFileSync(datedPath, JSON.stringify(payload));
  fs.writeFileSync(latestReviewsPath, JSON.stringify(payload));

  if (!stopForBudget && !IS_TOPUP && completedUnique.length >= allVerifiedStores.length && fs.existsSync(checkpointPath)) {
    fs.unlinkSync(checkpointPath);
  }

  console.log(`\n[2b-scrape-apify-90d] COMPLETE:`);
  console.log(`  - Completed stores:  ${completedUnique.length} / ${allVerifiedStores.length}`);
  console.log(`  - Total 90d reviews: ${dedupedReviews.length} (newest since ${CUTOFF_DATE})`);
  console.log(`  - Apify balance:     $${finalBudget.used.toFixed(2)} used / $${finalBudget.max.toFixed(2)} max ($${finalBudget.remaining.toFixed(2)} remaining)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
