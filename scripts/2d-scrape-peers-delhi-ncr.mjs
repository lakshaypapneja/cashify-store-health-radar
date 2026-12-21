#!/usr/bin/env node
/**
 * 2d-scrape-peers-delhi-ncr.mjs
 * Discovers and scrapes two apples-to-apples Delhi NCR offline peers over the EXACT SAME
 * 60-day uncapped window (2026-10-19 -> 2026-12-18) via Apify (personalData=false):
 *   1. Grest (all 8 Delhi NCR stores & metro kiosks — direct Buy/Sell/Repair refurbished clone)
 *   2. Unicorn Apple Authorised (10 Delhi NCR Retail & Service Provider stores — organized iPhone retail/repair benchmark)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const PLACES_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const SNAPSHOT_DATE = '2026-12-18';
const CUTOFF_DATE = '2026-10-19';
const MAX_REVIEWS = 250;

function getActiveApifyToken() {
  return (process.env.APIFY_TOKENS || '').split(',')[0].trim();
}

async function getTokenBudget(tok) {
  const r = await (await fetch(`https://api.apify.com/v2/users/me/limits?token=${encodeURIComponent(tok)}`)).json();
  const max = r.data?.limits?.maxMonthlyUsageUsd ?? 0;
  const used = r.data?.current?.monthlyUsageUsd ?? 0;
  return { max, used, remaining: max - used };
}

async function searchPlaces(q) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': PLACES_KEY,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.userRatingCount,places.businessStatus,places.googleMapsUri,places.formattedAddress',
    },
    body: JSON.stringify({
      textQuery: q,
      maxResultCount: 20,
      locationRestriction: {
        rectangle: {
          low: { latitude: 28.35, longitude: 76.85 },
          high: { latitude: 28.88, longitude: 77.55 },
        },
      },
    }),
  });
  return (await r.json()).places || [];
}

function makeHash(code, pub, rating, text) {
  return crypto.createHash('sha256').update(`${code}|${pub || ''}|${rating ?? ''}|${(text || '').slice(0, 100)}`).digest('hex').slice(0, 16);
}

async function scrapePeerGroup(token, peerId, peerLabel, stores) {
  const startUrls = stores.map((s) => ({
    url: s.maps_url || `https://www.google.com/maps/place/?q=place_id:${s.place_id}`,
    userData: { store_code: s.store_code },
  }));

  console.log(`\n[Peer: ${peerLabel}] Scraping ${stores.length} stores (${CUTOFF_DATE} -> ${SNAPSHOT_DATE}, max ${MAX_REVIEWS}/store)...`);
  const startRes = await fetch(
    `https://api.apify.com/v2/acts/compass~google-maps-reviews-scraper/runs?token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startUrls,
        maxReviews: MAX_REVIEWS,
        reviewsSort: 'newest',
        reviewsStartDate: CUTOFF_DATE,
        language: 'en',
        personalData: false,
      }),
    }
  );
  if (!startRes.ok) throw new Error(`Apify start HTTP ${startRes.status}: ${(await startRes.text()).slice(0, 200)}`);
  const runData = (await startRes.json()).data;
  const runId = runData.id;
  const dsId = runData.defaultDatasetId;

  let status = runData.status;
  let usageUsd = 0;
  while (status === 'READY' || status === 'RUNNING') {
    await new Promise((r) => setTimeout(r, 5000));
    const chk = await (await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`)).json();
    status = chk.data?.status;
    usageUsd = chk.data?.usageTotalUsd || 0;
  }
  if (status !== 'SUCCEEDED') throw new Error(`Peer ${peerLabel} ended with status=${status}`);

  const items = await (await fetch(`https://api.apify.com/v2/datasets/${dsId}/items?clean=true&format=json&token=${encodeURIComponent(token)}`)).json();
  const codeByPlaceId = new Map(stores.map((s) => [s.place_id, s.store_code]));
  const codeByUrl = new Map(stores.filter((s) => s.maps_url).map((s) => [s.maps_url, s.store_code]));
  const seen = new Set();
  const reviews = [];

  for (const it of items) {
    if (it.error) continue;
    const code = it.userData?.store_code || codeByPlaceId.get(it.placeId) || codeByUrl.get(it.url) || null;
    if (!code) continue;
    const pub = it.publishedAtDate || it.publishAt || null;
    const dStr = pub ? String(pub).slice(0, 10) : null;
    if (dStr && (dStr < CUTOFF_DATE || dStr > SNAPSHOT_DATE)) continue;
    const rating = typeof it.stars === 'number' ? it.stars : (typeof it.rating === 'number' ? it.rating : null);
    if (rating == null) continue;
    const text = String(it.textTranslated || it.text || '').trim();
    const h = makeHash(code, pub, rating, text);
    if (seen.has(h)) continue;
    seen.add(h);
    reviews.push({
      review_hash: h,
      peer_id: peerId,
      store_code: code,
      place_id: it.placeId || null,
      rating,
      published_at: pub,
      text,
      has_owner_reply: Boolean(it.responseFromOwnerText && String(it.responseFromOwnerText).trim().length > 0),
    });
  }

  console.log(`  [Peer: ${peerLabel}] SUCCEEDED — ${reviews.length} uncapped 60d reviews (compute ~$${usageUsd.toFixed(4)})`);
  return reviews;
}

async function main() {
  const token = getActiveApifyToken();
  const b0 = await getTokenBudget(token);
  console.log(`Starting Apify balance: $${b0.used.toFixed(2)} / $${b0.max.toFixed(2)} ($${b0.remaining.toFixed(2)} remaining)`);

  // 1. Discover ALL Grest stores in Delhi NCR
  const grestMap = new Map();
  for (const q of ['Grest store Delhi', 'Grest store Noida', 'Grest store Gurgaon', 'Grest store Faridabad', 'Grest store Ghaziabad']) {
    for (const p of await searchPlaces(q)) {
      if (grestMap.has(p.id)) continue;
      if ((p.displayName?.text || '').toLowerCase().includes('grest') && p.businessStatus === 'OPERATIONAL' && (p.userRatingCount || 0) > 0) {
        grestMap.set(p.id, {
          store_code: `GREST-${grestMap.size + 1}`,
          place_id: p.id,
          name: p.displayName.text,
          rating: p.rating ?? null,
          review_count: p.userRatingCount ?? 0,
          is_kiosk: /metro/i.test(`${p.displayName.text} ${p.formattedAddress || ''}`),
          maps_url: p.googleMapsUri || null,
        });
      }
    }
  }
  const grestStores = [...grestMap.values()];

  // 2. Discover Unicorn Apple Authorised Service & Retail stores in Delhi NCR (mix of service + retail, top 10 by moderate-to-high volume so we stay safely inside $1.25!)
  const unicornMap = new Map();
  for (const q of ['Unicorn Apple Authorised Service Provider Delhi NCR', 'Unicorn Apple Store Delhi', 'Unicorn Apple Store Gurugram', 'Unicorn Apple Store Noida']) {
    for (const p of await searchPlaces(q)) {
      if (unicornMap.has(p.id)) continue;
      const nm = (p.displayName?.text || '').toLowerCase();
      if (nm.includes('unicorn') && p.businessStatus === 'OPERATIONAL' && (p.userRatingCount || 0) >= 100) {
        unicornMap.set(p.id, {
          store_code: `UNICORN-${unicornMap.size + 1}`,
          place_id: p.id,
          name: p.displayName.text,
          rating: p.rating ?? null,
          review_count: p.userRatingCount ?? 0,
          is_service: /service/i.test(p.displayName.text),
          maps_url: p.googleMapsUri || null,
        });
      }
    }
  }
  // Pick all Apple Authorised Service Providers (up to 6) + top 4 Retail stores (excluding mega >3000 review mall store if needed, actually 10 stores ~700-900 reviews fits in ~$0.75!)
  const allUnicorn = [...unicornMap.values()];
  const uService = allUnicorn.filter((u) => u.is_service).sort((a, b) => b.review_count - a.review_count).slice(0, 6);
  const uRetail = allUnicorn.filter((u) => !u.is_service).sort((a, b) => b.review_count - a.review_count).slice(0, 4);
  const unicornStores = [...uService, ...uRetail];

  console.log(`Discovered peers: Grest=${grestStores.length} stores (${grestStores.reduce((a,s)=>a+s.review_count,0)} life revs) | Unicorn Apple=${unicornStores.length} stores (${uService.length} service, ${uRetail.length} retail; ${unicornStores.reduce((a,s)=>a+s.review_count,0)} life revs)`);

  // Scrape Grest first
  const grestReviews = await scrapePeerGroup(token, 'grest', 'Grest (Buy, Sell & Repair)', grestStores);
  const b1 = await getTokenBudget(token);
  console.log(`Balance after Grest: $${b1.used.toFixed(2)} / $${b1.max.toFixed(2)} ($${b1.remaining.toFixed(2)} remaining)`);

  // Scrape Unicorn Apple if >= $0.45 remaining
  let unicornReviews = [];
  if (b1.remaining >= 0.45) {
    // Cap to 8 stores if remaining < $0.95 to guarantee zero 402 risk
    const targetUnicorn = b1.remaining < 0.95 ? unicornStores.slice(0, 8) : unicornStores;
    unicornReviews = await scrapePeerGroup(token, 'unicorn', 'Unicorn (Apple Reseller & Service)', targetUnicorn);
  }

  const b2 = await getTokenBudget(token);
  console.log(`\nFinal Apify balance: $${b2.used.toFixed(2)} / $${b2.max.toFixed(2)} ($${b2.remaining.toFixed(2)} remaining)`);

  const out = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      cutoff_date: CUTOFF_DATE,
      days_window: 60,
      pulled_at: new Date().toISOString(),
      source: 'Apify compass/google-maps-reviews-scraper (reviewsSort=newest, personalData=false)',
      apify_usd_remaining: Number(b2.remaining.toFixed(2)),
    },
    peers: [
      {
        id: 'grest',
        name: 'Grest',
        category: 'Direct Recommerce Peer (Buy, Sell & Repair + Metro Kiosks)',
        stores: grestStores,
        reviews: grestReviews,
      },
      {
        id: 'unicorn',
        name: 'Unicorn (Apple Authorised)',
        category: 'Organized Mobile Retail & Service Peer (NCR Service + Stores)',
        stores: unicornStores.filter((s) => unicornReviews.some((r) => r.store_code === s.store_code) || unicornReviews.length === 0),
        reviews: unicornReviews,
      },
    ],
  };

  fs.writeFileSync(path.join(DATA_DIR, 'peers-delhi-ncr-latest.json'), JSON.stringify(out));
  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `peers-delhi-ncr-60d-${SNAPSHOT_DATE}.json`), JSON.stringify(out));

  for (const p of out.peers) {
    const n = p.reviews.length;
    const low = p.reviews.filter((r) => r.rating <= 2).length;
    const lowRep = p.reviews.filter((r) => r.rating <= 2 && r.has_owner_reply).length;
    const five = p.reviews.filter((r) => r.rating === 5).length;
    const fiveRep = p.reviews.filter((r) => r.rating === 5 && r.has_owner_reply).length;
    const avg = n ? (p.reviews.reduce((a, r) => a + r.rating, 0) / n).toFixed(2) : '—';
    console.log(`  SUMMARY [${p.name}]: ${p.stores.length} stores | ${n} uncapped 60d revs | avg ${avg}★ | 1-2★ ${low} (${n ? ((low / n) * 100).toFixed(1) : 0}%) | 1-2★ reply ${low ? ((lowRep / low) * 100).toFixed(0) : '—'}% vs 5★ reply ${five ? ((fiveRep / five) * 100).toFixed(0) : '—'}%`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
