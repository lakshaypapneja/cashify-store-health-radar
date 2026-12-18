#!/usr/bin/env node
/**
 * 2a-enrich-google-places.mjs
 * Enriches all discovered Cashify India stores with live Google lifetime rating,
 * total review count, businessStatus, place_id, and canonical Google Maps URI
 * via Google Places API (New). Never stores reviewer PII.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim().replace(/^["']|["']$/g, '');
if (!API_KEY) {
  console.error('Error: GOOGLE_PLACES_API_KEY is required in .env');
  process.exit(1);
}

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const CONCURRENCY = 16;
const SEARCH_FIELD_MASK = 'places.id,places.displayName,places.rating,places.userRatingCount,places.businessStatus,places.googleMapsUri,places.formattedAddress';

async function searchCashifyPlace(store, retries = 2) {
  const query = store.name.toLowerCase().includes('cashify')
    ? `${store.name} ${store.city}`
    : `Cashify ${store.name} ${store.city}`;

  const body = {
    textQuery: query,
    maxResultCount: 3,
  };
  if (store.lat != null && store.lng != null) {
    body.locationBias = {
      circle: {
        center: { latitude: store.lat, longitude: store.lng },
        radius: 1200.0,
      },
    };
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': API_KEY,
          'X-Goog-FieldMask': SEARCH_FIELD_MASK,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify(body),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return { ok: false, status: res.status };
      const json = await res.json();
      const places = json.places || [];
      if (!places.length) return { ok: false, notFound: true };
      // Prefer a place whose displayName contains "cashify"
      const match =
        places.find((p) => (p.displayName?.text || '').toLowerCase().includes('cashify')) ||
        places[0];
      return { ok: true, data: match };
    } catch (err) {
      if (attempt === retries) return { ok: false, error: err.message };
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  return { ok: false, error: 'exhausted' };
}

async function resolveShortUrl(url) {
  if (!url || url.includes('google.com/maps/place')) return url;
  try {
    const r = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    return r.url || url;
  } catch {
    return url;
  }
}

async function main() {
  const storesPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stores-latest.json'), 'utf8'));
  const stores = storesPayload.stores || [];

  console.log(`[2a-enrich-google-places] Enriching ${stores.length} Cashify stores via Google Places API (New)...`);

  let idx = 0;
  let matched = 0;
  let cashifyNamed = 0;
  let closed = 0;
  const enriched = new Array(stores.length);

  async function worker() {
    while (idx < stores.length) {
      const myIdx = idx++;
      const s = stores[myIdx];
      let resolvedMapsUrl = await resolveShortUrl(s.maps_url);
      const res = await searchCashifyPlace(s);

      if (res.ok && res.data) {
        const d = res.data;
        const disp = d.displayName?.text || '';
        const isCashify = disp.toLowerCase().includes('cashify');
        if (isCashify) cashifyNamed++;
        if (d.businessStatus && d.businessStatus !== 'OPERATIONAL') closed++;
        matched++;
        enriched[myIdx] = {
          ...s,
          place_id: d.id || null,
          google_display_name: disp || null,
          is_cashify_verified: isCashify,
          google_rating: typeof d.rating === 'number' ? d.rating : null,
          google_review_count: typeof d.userRatingCount === 'number' ? d.userRatingCount : null,
          business_status: d.businessStatus || 'OPERATIONAL',
          maps_url: d.googleMapsUri || resolvedMapsUrl || null,
          canonical_maps_url: d.id ? `https://www.google.com/maps/place/?q=place_id:${d.id}` : (resolvedMapsUrl || null),
        };
      } else {
        enriched[myIdx] = {
          ...s,
          place_id: null,
          google_display_name: null,
          is_cashify_verified: false,
          google_rating: null,
          google_review_count: null,
          business_status: 'UNKNOWN',
          maps_url: resolvedMapsUrl || null,
          canonical_maps_url: resolvedMapsUrl || null,
        };
      }

      if ((myIdx + 1) % 50 === 0 || myIdx + 1 === stores.length) {
        console.log(`  Progress: ${myIdx + 1}/${stores.length} — matched:${matched} (cashify-named:${cashifyNamed}, non-operational:${closed})`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Deduplicate by place_id (if two Cashify directory entries point to the exact same Google Maps listing)
  const seenPlaceIds = new Set();
  const deduped = [];
  let dupRemoved = 0;
  for (const s of enriched) {
    if (s.place_id) {
      if (seenPlaceIds.has(s.place_id)) {
        dupRemoved++;
        continue;
      }
      seenPlaceIds.add(s.place_id);
    }
    deduped.push(s);
  }

  const withRating = deduped.filter((s) => s.google_rating != null && (s.google_review_count || 0) > 0);
  const totalLifetimeRevs = withRating.reduce((acc, s) => acc + (s.google_review_count || 0), 0);

  const out = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'cashify.in/offline-stores enriched via Google Places API (New)',
      raw_discovered: stores.length,
      deduped_stores: deduped.length,
      duplicates_removed: dupRemoved,
      matched_google_places: matched,
      cashify_name_verified: cashifyNamed,
      stores_with_ratings: withRating.length,
      total_lifetime_reviews: totalLifetimeRevs,
      non_operational_flagged: closed,
    },
    stores: deduped,
  };

  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `stores-enriched-${SNAPSHOT_DATE}.json`), JSON.stringify(out, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, 'stores-enriched-latest.json'), JSON.stringify(out, null, 2));

  console.log('\n[2a-enrich-google-places] COMPLETE:');
  console.log(`  - Deduped stores:         ${deduped.length} (${dupRemoved} duplicate place_ids removed)`);
  console.log(`  - Cashify name verified:  ${cashifyNamed}/${deduped.length}`);
  console.log(`  - With live rating >0rev: ${withRating.length}`);
  console.log(`  - Total lifetime reviews: ${totalLifetimeRevs.toLocaleString()}`);
  console.log(`  - Non-operational:        ${closed}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
