#!/usr/bin/env node
/**
 * 3-tag-and-compute.mjs
 * Computes Cashify Store Health Radar (Pan-India 90-Day Census) from:
 *   - data/stores-enriched-latest.json (272 verified operational Cashify stores)
 *   - data/reviews-90d-latest.json     (Apify newest-first last-90-days Google Maps reviews)
 *
 * Classifies every 1-3★ written review across 8 Cashify-specific CX themes using:
 *   Stage 1: Deterministic keyword rules
 *   Stage 2: Gemini LLM classification pass (gemini-3.5-flash-lite) on untagged / ambiguous reviews
 *
 * Outputs static JSON payload to data/dashboard-data.json (zero reviewer PII).
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

// Strict eligibility thresholds
const FALLING_MIN_RECENT_90D = 8;
const NEW_STORE_MONTHS = 18;
const NEW_STORE_MIN_REVIEWS_TO_FLAG = 10;

const THEMES = [
  {
    id: 'buyback_requote',
    label: 'Buyback price drop / re-quote',
    line: 'Buyback',
    patterns: [
      /\b(low\s*price|very\s+less\s+(price|value|amount|money|rate)|less\s+value|less\s+price|lowball|peanuts)\b/i,
      /\b(online|app|website|quoted|quote|shown|estimated)\b.{0,45}\b(less|lower|dropped|deduct|cut|reduced|half|mismatch|different|change)\b/i,
      /\b(sell|selling|sold|exchange|buyback|trade[- ]?in)\b.{0,40}\b(less|low|cheap|deduct|drop|reduced|unfair|worst\s+price|bad\s+price)\b/i,
      /\b(deduct(ed|ing|ion)?|slash(ed)?|cut)\b.{0,35}\b(price|value|amount|rupees|rs|₹|money|scratch|minor)\b/i,
      /\b(offer(ed|ing)?\s+(very\s+)?(less|low|half|ridiculous))\b/i,
    ],
  },
  {
    id: 'refurbished_defect',
    label: 'Refurbished device QC / defect',
    line: 'Refurbished',
    patterns: [
      /\b(refurbished|second\s*hand|pre[- ]?owned|used\s+(phone|iphone|mobile|laptop))\b.{0,45}\b(defect|faulty|issue|problem|damage|bad|worst|dead|drain|heat|hanging|lag|broken|duplicate|fake|scratch)\b/i,
      /\b(bought|purchased|buy)\b.{0,35}\b(phone|iphone|mobile|device|laptop)\b.{0,45}\b(battery|screen|display|camera|speaker|mic|network|heating|drain|not\s+working|stopped\s+working|issue|problem|defect|faulty)\b/i,
      /\b(battery\s+(health|drain|backup|issue|problem|bad|dead|swollen|fake|duplicate)|boosted\s+battery)\b/i,
      /\b(superb|good|fair)\s+(condition|grade)\b.{0,35}\b(scratch|dent|defect|bad|poor|duplicate|issue)\b/i,
    ],
  },
  {
    id: 'repair_quality',
    label: 'Repair quality / parts / delay',
    line: 'Repair',
    patterns: [
      /\b(repair(ed|ing)?|screen\s+replace|display\s+replace|glass\s+replace|battery\s+replace|servicing)\b.{0,45}\b(bad|worst|poor|pathetic|broke|broken|again|not\s+working|issue|problem|damage|duplicate|fake|local|delay|late|days|glue|touch|fingerprint|face\s*id)\b/i,
      /\b(duplicate|fake|local|cheap|third[- ]?class|low[- ]?quality)\s+(screen|display|glass|battery|part|parts|folder|panel|spare)\b/i,
      /\b(after\s+repair|post\s+repair|after\s+replacing|after\s+changing)\b.{0,40}\b(not\s+working|stopped|broke|issue|problem|touch|camera|speaker|sensor|fingerprint|drain)\b/i,
      /\b(damaged?\s+my\s+(phone|mobile|device|screen|back|motherboard)|ruined\s+my\s+phone|spoiled\s+my\s+phone)\b/i,
      /\b(technician|engineer)\b.{0,35}\b(untrained|inexperienced|broke|damaged|careless|bad|worst|incompetent)\b/i,
    ],
  },
  {
    id: 'staff_behaviour',
    label: 'Staff behaviour & attitude',
    line: 'Store Ops',
    patterns: [
      /\b(rude|arrogant|impolite|disrespectful|unprofessional|misbehav|hostile|attitude|behaviour|behavior|illiterate|mannerless|ego)\b/i,
      /\b(staff|employee|manager|salesman|executive|representative|store\s+person|guy|boys)\b.{0,40}\b(rude|bad|worst|unhelpful|pathetic|arrogant|ignoring|ignored|careless|untrained|lazy|no\s+response|argument)\b/i,
      /\b(no\s+one|nobody)\s+(attended|helped|bothered|cares|listens|responded)\b/i,
      /\b(worst|horrible|terrible|pathetic)\s+(staff|service|experience|behaviour|behavior|customer\s+service)\b/i,
    ],
  },
  {
    id: 'warranty_refund',
    label: 'Warranty / refund / return refusal',
    line: 'After-Sales',
    patterns: [
      /\b(warranty|guarantee|refund|return|replacement|exchange)\b.{0,40}\b(refus|deni|reject|not\s+given|no\s+refund|didn't|did\s+not|won't|issue|problem|hassle|claim|fake|scam|useless|delay|stuck|pending|not\s+received)\b/i,
      /\b(no\s+refund|refused\s+to\s+(refund|replace|exchange|return|repair)|not\s+covered\s+under\s+warranty|warranty\s+is\s+(a\s+)?(scam|joke|fake|useless))\b/i,
      /\b(money\s+back|refund\s+not|claim\s+reject|avoid(ing)?\s+warranty)\b/i,
    ],
  },
  {
    id: 'pricing_billing',
    label: 'Overpricing / hidden fees / payout',
    line: 'Pricing & Billing',
    patterns: [
      /\b(overpriced|too\s+expensive|very\s+expensive|costly|high\s+price|higher\s+than\s+(market|local|online|apple|service\s+center)|not\s+worth\s+the\s+(price|money))\b/i,
      /\b(hidden\s+charge|extra\s+charge|overcharg|billing\s+(issue|error|scam)|no\s+bill|gst\s+extra|forced\s+(to\s+buy|accessories|charger|cover))\b/i,
      /\b(payment|payout|upi|transfer|cash)\b.{0,35}\b(delay|not\s+received|pending|stuck|failed|problem|issue|late)\b/i,
      /\b(cheaper\s+(in\s+)?(local|outside|market|online|flipkart|amazon))\b/i,
    ],
  },
  {
    id: 'wait_time_ops',
    label: 'Wait time / store hours / stockout',
    line: 'Store Ops',
    patterns: [
      /\b(wait(ing|ed)?\s+(for\s+)?(\d+\s*(min|mins|minutes|hr|hrs|hour|hours|days)|too\s+long|long\s+time|a\s+long|forever))\b/i,
      /\b(long\s+wait|huge\s+wait|slow\s+service|very\s+slow|took\s+\d+\s*(min|minutes|hours|days)|waste(d)?\s+(my\s+)?time|kept\s+waiting|made\s+me\s+wait)\b/i,
      /\b(store\s+(was\s+)?closed|shop\s+(was\s+)?closed|closed\s+during|out\s+of\s+stock|not\s+available|no\s+stock|part\s+not\s+available|phone\s+not\s+available)\b/i,
      /\b(multiple\s+visits|visited\s+\d+\s+times|coming\s+back\s+again|didn't\s+pick\s+up\s+(the\s+)?call|no\s+one\s+picks?\s+up)\b/i,
    ],
  },
  {
    id: 'trust_transparency',
    label: 'Trust, transparency & fake promises',
    line: 'Trust',
    patterns: [
      /\b(scam|scammer|fraud|fraudulent|cheat|cheated|cheating|loot|looting|thief|fake\s+promises?|mislead|misleading|dishonest|liar|lied|lying)\b/i,
      /\b(forced?\s+(me\s+)?to\s+give\s+5|ask(ed|ing)?\s+for\s+5\s*star|fake\s+reviews?|paid\s+reviews?|manipulat)\b/i,
      /\b(don't\s+trust|never\s+trust|lost\s+trust|zero\s+transparency|untrustworthy|beware|stay\s+away|do\s+not\s+visit|don't\s+visit|avoid\s+this\s+store)\b/i,
    ],
  },
];

const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id));

function keywordTag(text) {
  if (!text || text.length < 4) return [];
  return THEMES.filter((t) => t.patterns.some((re) => re.test(text))).map((t) => t.id);
}

async function classifyBatchWithGemini(batch) {
  const prompt = [
    'You are auditing customer complaints in Google Maps reviews of Cashify mobile retail, buyback, refurbished-phone, and repair stores across India.',
    'For each review below (1 to 3 stars), assign 0 to 3 theme IDs from ONLY this exact list:',
    '- buyback_requote: Low buyback offer, online quote dropped at store, unfair deductions when selling a phone.',
    '- refurbished_defect: Issues with a bought refurbished/pre-owned phone (battery health/drain, screen, camera, heating, duplicate parts, defective device).',
    '- repair_quality: Poor screen/battery/glass repair, duplicate spare parts, device damaged during repair, repair delays.',
    '- staff_behaviour: Rude, arrogant, unhelpful, ignoring, or unprofessional store staff/manager.',
    '- warranty_refund: Refused warranty claim, return/replacement/refund denied or delayed.',
    '- pricing_billing: Overpriced devices/repairs, hidden fees, billing/GST issues, forced upsells, or payment/UPI payout delays.',
    '- wait_time_ops: Long wait times, slow service, store closed during hours, stock/part unavailability, unanswered calls.',
    '- trust_transparency: Scam/fraud accusations, fake promises, misleading info, forced 5-star reviews, data/IMEI/authenticity mistrust.',
    'Return ONLY a valid JSON object mapping each id (review_hash) to an array of matching theme IDs (or [] if praise/empty/ambiguous).',
    'Reviews:',
    JSON.stringify(batch.map((r) => ({ id: r.review_hash, stars: r.rating, text: r.text.slice(0, 420) }))),
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const t = await res.text();
        console.warn(`  [warn] Gemini HTTP ${res.status}: ${t.slice(0, 140)}`);
        return null;
      }
      const json = await res.json();
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return JSON.parse(rawText);
    } catch (err) {
      if (attempt === 3) {
        console.warn(`  [warn] Gemini batch failed after 3 attempts: ${err.message}`);
        return null;
      }
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  return null;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round(val, dec = 2) {
  if (val == null || Number.isNaN(val)) return null;
  const f = 10 ** dec;
  return Math.round(val * f) / f;
}

function weekBucketStart(isoDate) {
  const dt = new Date(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function computeHealthScore({ lifetimeRating, delta90, lowStarShare90, reviewCount }) {
  // 1. Lifetime rating (35 pts): maps 3.0 -> 0, 5.0 -> 35
  const r = lifetimeRating ?? 4.0;
  const ratingPts = Math.max(0, Math.min(35, ((r - 3.0) / 2.0) * 35));

  // 2. True 90-day trend (30 pts): 0.0 delta = 22 pts, -2.0 delta = 0 pts, +0.5 delta = 30 pts
  let trendPts = 22;
  if (delta90 != null) {
    trendPts = delta90 >= 0
      ? Math.min(30, 22 + delta90 * 16)
      : Math.max(0, 22 + delta90 * 11);
  }

  // 3. True 90-day 1-2★ share (25 pts): 0% -> 25 pts, 50%+ -> 0 pts
  const lowShare = lowStarShare90 ?? 0;
  const lowStarPts = Math.max(0, Math.min(25, (1 - Math.min(1, lowShare * 2)) * 25));

  // 4. Lifetime volume depth (10 pts)
  const volPts = Math.max(0, Math.min(10, (Math.log10((reviewCount || 0) + 1) / 3.5) * 10));

  return round(Math.max(0, Math.min(100, ratingPts + trendPts + lowStarPts + volPts)), 1);
}

function cleanQuoteText(str) {
  return String(str || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanStoreDisplayName(rawName) {
  let n = String(rawName || '').trim();
  n = n
    .replace(/^Cashify\s+(?:Select\s+Store|Mobile\s+Phone\s+Store|Mobile\s+Buy,?\s*Sell\s*(?:and|&)\s*Repair\s*Store|Buy,?\s*Sell,?\s*(?:and|&)\s*Repair\s*(?:Mobile\s*)?Store(?:\s*Kiosk\s*in)?|Mobile\s+Phone\s+Kiosk\s+in|Mobile\s+Phone\s+|Kiosk\s*[–-]\s*)/i, '')
    .replace(/^[\s|–-]+/, '')
    .replace(/^(?:Buy,?\s*Sell\s*(?:&|and)\s*Repair\s*(?:Mobile\s*Phones?\s*)?(?:in|at)\s+|Buy\s+Premium\s+Devices\s+in\s+)/i, '')
    .trim();
  return n || rawName;
}

function bandOf(score) {
  if (score < 55) return 'critical';
  if (score < 75) return 'watch';
  if (score < 88) return 'healthy';
  return 'strong';
}

async function main() {
  const storesPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stores-enriched-latest.json'), 'utf8'));
  const reviewsPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'reviews-90d-latest.json'), 'utf8'));

  const activeStores = (storesPayload.stores || []).filter(
    (s) => s.is_cashify_verified && s.business_status === 'OPERATIONAL' && (s.google_review_count || 0) > 0
  );
  const storeCodeSet = new Set(activeStores.map((s) => s.store_code));
  const metaUpdates = reviewsPayload.store_meta_updates || {};

  // Update store ratings/counts with freshest Apify totalScore/reviewsCount if available
  for (const s of activeStores) {
    const upd = metaUpdates[s.store_code];
    if (upd) {
      if (typeof upd.totalScore === 'number') s.google_rating = upd.totalScore;
      if (typeof upd.reviewsCount === 'number' && upd.reviewsCount > 0) s.google_review_count = upd.reviewsCount;
    }
  }

  const allReviews = (reviewsPayload.reviews || [])
    .map((r) => ({ ...r, store_code: String(r.store_code || '').trim().toUpperCase() }))
    .filter((r) => storeCodeSet.has(r.store_code) && r.rating != null);

  console.log(`[3-tag-and-compute] Processing ${activeStores.length} active Cashify India stores & ${allReviews.length} newest 90d reviews...`);

  // Load LLM cache
  const llmCachePath = path.join(DATA_DIR, 'llm-tags-cache.json');
  let llmCache = {};
  if (fs.existsSync(llmCachePath)) {
    try { llmCache = JSON.parse(fs.readFileSync(llmCachePath, 'utf8')); } catch { llmCache = {}; }
  }

  // Stage 1: Deterministic keywords + Stage 2: Gemini LLM on ALL 1-3★ text reviews >= 15 chars!
  // Using Gemini on EVERY 1-3★ written review (not just untagged ones) boosts accuracy and catches nuanced Hinglish/complaints!
  let keywordMatched = 0;
  let llmFromCache = 0;
  for (const r of allReviews) {
    r.keyword_themes = r.rating <= 3 ? keywordTag(r.text) : [];
    r.themes = [...r.keyword_themes];
    if (r.keyword_themes.length > 0) keywordMatched++;
    if (r.rating <= 3 && r.text && r.text.length >= 15 && Array.isArray(llmCache[r.review_hash])) {
      const valid = llmCache[r.review_hash].filter((t) => VALID_THEME_IDS.has(t));
      // Prefer Gemini tags combined with keyword tags for comprehensive precision
      r.themes = [...new Set([...valid, ...r.keyword_themes])];
      llmFromCache++;
    }
  }

  const toClassify = allReviews.filter(
    (r) => r.rating <= 3 && r.text && r.text.length >= 15 && !Array.isArray(llmCache[r.review_hash])
  );
  let llmFresh = 0;
  if (GEMINI_API_KEY && toClassify.length > 0) {
    console.log(`  [Gemini] Classifying ${toClassify.length} 1-3★ written reviews in batches via ${GEMINI_MODEL}...`);
    const BATCH = 50;
    const byHash = new Map(toClassify.map((r) => [r.review_hash, r]));
    for (let i = 0; i < toClassify.length; i += BATCH) {
      const slice = toClassify.slice(i, i + BATCH);
      const res = await classifyBatchWithGemini(slice);
      if (res && typeof res === 'object') {
        let taggedInBatch = 0;
        for (const [h, tags] of Object.entries(res)) {
          const r = byHash.get(h);
          if (!r || !Array.isArray(tags)) continue;
          const valid = tags.filter((t) => VALID_THEME_IDS.has(t));
          llmCache[h] = valid;
          r.themes = [...new Set([...valid, ...r.keyword_themes])];
          llmFresh++;
          if (valid.length > 0) taggedInBatch++;
        }
        console.log(`    Batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(toClassify.length / BATCH)}: processed ${slice.length} -> ${taggedInBatch} tagged by Gemini`);
      }
      if (i + BATCH < toClassify.length) await new Promise((r) => setTimeout(r, 1200));
    }
    fs.writeFileSync(llmCachePath, JSON.stringify(llmCache));
  } else {
    console.log(`  [Gemini] Skipped (cached=${llmFromCache}, remaining=${toClassify.length}, key=${Boolean(GEMINI_API_KEY)})`);
  }

  // Group reviews by store
  const revsByStore = new Map();
  for (const r of allReviews) {
    if (!revsByStore.has(r.store_code)) revsByStore.set(r.store_code, []);
    revsByStore.get(r.store_code).push(r);
  }

  // Compute snapshot & 18-month cutoff
  const snapshotDate = reviewsPayload.meta.snapshot_date || new Date().toISOString().slice(0, 10);
  const cutoff18m = new Date(Date.parse(`${snapshotDate}T00:00:00Z`) - 18 * 30.4375 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // Compute Metro & City medians (lifetime)
  const metroRatingsMap = new Map();
  const cityRatingsMap = new Map();
  for (const s of activeStores) {
    if (s.google_rating == null) continue;
    if (!metroRatingsMap.has(s.metro_cluster)) metroRatingsMap.set(s.metro_cluster, []);
    metroRatingsMap.get(s.metro_cluster).push(s.google_rating);
    if (!cityRatingsMap.has(s.city)) cityRatingsMap.set(s.city, []);
    cityRatingsMap.get(s.city).push(s.google_rating);
  }
  const nationalMedianLifetime = round(median(activeStores.map((s) => s.google_rating).filter((v) => v != null)), 2);

  // Weekly 90-day trend (national)
  const weeklyMap = new Map();
  for (const r of allReviews) {
    if (!r.published_at) continue;
    const wk = weekBucketStart(r.published_at);
    if (!wk) continue;
    if (!weeklyMap.has(wk)) weeklyMap.set(wk, { week: wk, total: 0, low_star: 0, sum: 0 });
    const b = weeklyMap.get(wk);
    b.total++;
    b.sum += r.rating;
    if (r.rating <= 2) b.low_star++;
  }
  const weeklyTrend = [...weeklyMap.values()]
    .sort((a, b) => a.week.localeCompare(b.week))
    .filter((b) => b.total >= 15)
    .map((b) => ({
      week: b.week,
      total: b.total,
      low_star: b.low_star,
      low_star_share: round((b.low_star / b.total) * 100, 1),
      avg_rating: round(b.sum / b.total, 2),
    }));

  // Global theme counts & reply rates
  const themeCountsGlobal = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  let taggedComplaintsGlobal = 0;

  let lowStarTotalRevs = 0;
  let lowStarRepliedRevs = 0;
  let fiveStarTotalRevs = 0;
  let fiveStarRepliedRevs = 0;

  for (const r of allReviews) {
    if (r.rating <= 2) {
      lowStarTotalRevs++;
      if (r.has_owner_reply) lowStarRepliedRevs++;
    } else if (r.rating === 5) {
      fiveStarTotalRevs++;
      if (r.has_owner_reply) fiveStarRepliedRevs++;
    }
  }

  // Per-store metrics
  const computedStores = activeStores.map((s) => {
    const revs = revsByStore.get(s.store_code) || [];
    const r90Count = revs.length;
    const r90Mean = r90Count > 0 ? round(revs.reduce((a, b) => a + b.rating, 0) / r90Count, 2) : null;
    const r90LowCount = revs.filter((r) => r.rating <= 2).length;
    const r90LowReplied = revs.filter((r) => r.rating <= 2 && r.has_owner_reply).length;
    const r90FiveCount = revs.filter((r) => r.rating === 5).length;
    const r90FiveReplied = revs.filter((r) => r.rating === 5 && r.has_owner_reply).length;
    const r90LowShareFrac = r90Count > 0 ? r90LowCount / r90Count : 0;
    const r90LowSharePct = round(r90LowShareFrac * 100, 1);
    const delta90 = r90Mean != null && s.google_rating != null ? round(r90Mean - s.google_rating, 2) : null;

    const tCounts = {};
    for (const r of revs.filter((x) => x.rating <= 3)) {
      if (r.themes && r.themes.length > 0) {
        taggedComplaintsGlobal++;
        for (const t of r.themes) {
          tCounts[t] = (tCounts[t] || 0) + 1;
          themeCountsGlobal[t] = (themeCountsGlobal[t] || 0) + 1;
        }
      }
    }
    const topTheme90d = r90LowCount > 0
      ? (Object.entries(tCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null)
      : null;

    const healthScore = computeHealthScore({
      lifetimeRating: s.google_rating,
      delta90,
      lowStarShare90: r90LowShareFrac,
      reviewCount: s.google_review_count,
    });

    const metroMed = round(median(metroRatingsMap.get(s.metro_cluster) || []), 2) ?? nationalMedianLifetime;
    const isNew18m = Boolean(s.launch_date && s.launch_date >= cutoff18m);
    const belowMetroMedian = s.google_rating != null && metroMed != null && (s.google_review_count || 0) >= NEW_STORE_MIN_REVIEWS_TO_FLAG
      ? s.google_rating < metroMed
      : false;

    // Keep up to 6 anonymized 1-3★ verbatim quotes per store for clickable store drawer!
    const lowQuotes = revs
      .filter((r) => r.rating <= 3 && r.text && cleanQuoteText(r.text).length >= 10)
      .sort((a, b) => a.rating - b.rating || (b.published_at || '').localeCompare(a.published_at || ''))
      .slice(0, 6)
      .map((r) => {
        const cleaned = cleanQuoteText(r.text);
        return {
          rating: r.rating,
          date: r.published_at ? String(r.published_at).slice(0, 10) : null,
          themes: r.themes || [],
          replied: Boolean(r.has_owner_reply),
          text: cleaned.length > 360 ? `${cleaned.slice(0, 357).trim()}...` : cleaned,
        };
      });

    return {
      code: s.store_code,
      name: cleanStoreDisplayName(s.name),
      full_name: s.name,
      city: s.city,
      metro_cluster: s.metro_cluster,
      state: s.state,
      store_format: s.store_format,
      launch_date: s.launch_date,
      is_new_18m: isNew18m,
      rating: s.google_rating,
      review_count: s.google_review_count,
      r90_count: r90Count,
      r90_mean: r90Mean,
      delta_90d: delta90,
      low_star_count: r90LowCount,
      low_star_share: r90LowSharePct,
      low_star_reply_rate: r90LowCount > 0 ? round((r90LowReplied / r90LowCount) * 100, 1) : null,
      five_star_reply_rate: r90FiveCount > 0 ? round((r90FiveReplied / r90FiveCount) * 100, 1) : null,
      top_theme: topTheme90d,
      theme_counts: tCounts,
      health_score: healthScore,
      health_band: bandOf(healthScore),
      metro_median_rating: metroMed,
      below_metro_median: belowMetroMedian,
      delta_vs_metro_median: s.google_rating != null && metroMed != null ? round(s.google_rating - metroMed, 2) : null,
      maps_url: s.maps_url,
      store_url: s.store_url,
      quotes: lowQuotes,
      _revs: revs,
    };
  });

  // Build Metro / City comparison summary
  const metroGroups = new Map();
  for (const s of computedStores) {
    if (!metroGroups.has(s.metro_cluster)) metroGroups.set(s.metro_cluster, []);
    metroGroups.get(s.metro_cluster).push(s);
  }

  const metros = [...metroGroups.entries()]
    .map(([metro, arr]) => {
      const mRevs = arr.flatMap((s) => s._revs);
      const m90Count = mRevs.length;
      const m90Mean = m90Count > 0 ? round(mRevs.reduce((a, r) => a + r.rating, 0) / m90Count, 2) : null;
      const mMedLifetime = round(median(arr.map((s) => s.rating).filter((v) => v != null)), 2);
      const mMed90d = round(median(arr.filter((s) => s.r90_count > 0).map((s) => s.r90_mean)), 2);
      const mLowCount = mRevs.filter((r) => r.rating <= 2).length;
      const mLowReplied = mRevs.filter((r) => r.rating <= 2 && r.has_owner_reply).length;
      const mFiveCount = mRevs.filter((r) => r.rating === 5).length;
      const mFiveReplied = mRevs.filter((r) => r.rating === 5 && r.has_owner_reply).length;
      const mThemeCounts = {};
      for (const r of mRevs.filter((x) => x.rating <= 3)) {
        for (const t of r.themes || []) mThemeCounts[t] = (mThemeCounts[t] || 0) + 1;
      }
      const topThemes = Object.entries(mThemeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, count]) => ({ id, label: THEMES.find((t) => t.id === id)?.label || id, count }));
      const deltaMean = m90Mean != null && mMedLifetime != null ? round(m90Mean - mMedLifetime, 2) : null;
      const deltaMedian = mMed90d != null && mMedLifetime != null ? round(mMed90d - mMedLifetime, 2) : null;
      const sampleQuotes = mRevs
        .filter((r) => r.rating <= 2 && r.text && r.text.length >= 20)
        .sort((a, b) => a.rating - b.rating || (b.published_at || '').localeCompare(a.published_at || ''))
        .slice(0, 3)
        .map((r) => {
          const st = arr.find((x) => x.code === r.store_code);
          return {
            store_name: st?.name || r.store_code,
            rating: r.rating,
            date: r.published_at ? String(r.published_at).slice(0, 10) : null,
            themes: r.themes || [],
            text: cleanQuoteText(r.text).length > 260 ? `${cleanQuoteText(r.text).slice(0, 257).trim()}...` : cleanQuoteText(r.text),
          };
        });
      return {
        metro,
        state: arr[0]?.state || '',
        store_count: arr.length,
        stores_with_90d: arr.filter((s) => s.r90_count > 0).length,
        total_lifetime_reviews: arr.reduce((a, s) => a + (s.review_count || 0), 0),
        r90_reviews: m90Count,
        median_lifetime_rating: mMedLifetime,
        median_90d_rating: mMed90d,
        mean_90d_rating: m90Mean,
        delta_mean_vs_lifetime: deltaMean,
        delta_median_vs_lifetime: deltaMedian,
        low_star_count: mLowCount,
        low_star_share: m90Count > 0 ? round((mLowCount / m90Count) * 100, 1) : 0,
        low_star_reply_rate: mLowCount > 0 ? round((mLowReplied / mLowCount) * 100, 1) : null,
        five_star_reply_rate: mFiveCount > 0 ? round((mFiveReplied / mFiveCount) * 100, 1) : null,
        avg_health_score: round(arr.reduce((a, s) => a + s.health_score, 0) / arr.length, 1),
        bands: {
          critical: arr.filter((s) => s.health_band === 'critical').length,
          watch: arr.filter((s) => s.health_band === 'watch').length,
          healthy: arr.filter((s) => s.health_band === 'healthy').length,
          strong: arr.filter((s) => s.health_band === 'strong').length,
        },
        top_theme: topThemes[0]?.id || null,
        top_themes: topThemes,
        theme_counts: mThemeCounts,
        sample_quotes: sampleQuotes,
      };
    })
    .sort((a, b) => b.store_count - a.store_count || b.r90_reviews - a.r90_reviews);

  // Falling Fastest: stores with >= FALLING_MIN_RECENT_90D reviews AND negative delta
  const fallingCandidates = computedStores
    .filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D && s.delta_90d != null && s.delta_90d < 0)
    .sort((a, b) => a.delta_90d - b.delta_90d || b.low_star_share - a.low_star_share || b.r90_count - a.r90_count);

  const fallingFastest = fallingCandidates.slice(0, 50).map(({ _revs, ...rest }) => ({
    ...rest,
    driving_theme: rest.top_theme || rest.quotes.flatMap((q) => q.themes)[0] || null,
    quotes: rest.quotes.slice(0, 3),
  }));

  // Global summary metrics
  const total90dReviews = computedStores.reduce((sum, s) => sum + s.r90_count, 0);
  const total90dLow = computedStores.reduce((sum, s) => sum + s.low_star_count, 0);
  const avg90dRating = allReviews.length ? round(allReviews.reduce((a, r) => a + r.rating, 0) / allReviews.length, 2) : null;
  const median90dStoreRating = round(median(computedStores.filter((s) => s.r90_count >= 5).map((s) => s.r90_mean)), 2);
  const totalLifetimeReviews = computedStores.reduce((sum, s) => sum + (s.review_count || 0), 0);

  const themeBreakdown = THEMES.map((t) => ({
    id: t.id,
    label: t.label,
    line: t.line,
    count: themeCountsGlobal[t.id] || 0,
    share_of_tagged: taggedComplaintsGlobal > 0 ? round(((themeCountsGlobal[t.id] || 0) / taggedComplaintsGlobal) * 100, 1) : 0,
  })).sort((a, b) => b.count - a.count);

  // Build representative quotes per theme (national) for CX Playbook & Theme drilldown
  const quotesByTheme = {};
  for (const t of THEMES) {
    quotesByTheme[t.id] = allReviews
      .filter((r) => r.rating <= 2 && (r.themes || []).includes(t.id) && r.text && r.text.length >= 25)
      .sort((a, b) => a.rating - b.rating || (b.published_at || '').localeCompare(a.published_at || ''))
      .slice(0, 4)
      .map((r) => {
        const st = computedStores.find((x) => x.code === r.store_code);
        const cleaned = cleanQuoteText(r.text);
        return {
          store_code: r.store_code,
          store_name: st?.name || r.store_code,
          metro: st?.metro_cluster || '',
          rating: r.rating,
          date: r.published_at ? String(r.published_at).slice(0, 10) : null,
          text: cleaned.length > 280 ? `${cleaned.slice(0, 277).trim()}...` : cleaned,
        };
      });
  }

  // Format breakdown (Retail Store vs Metro Kiosk vs Cashify Select)
  const formatBreakdown = ['Retail Store', 'Metro Kiosk', 'Cashify Select']
    .map((fmt) => {
      const arr = computedStores.filter((s) => s.store_format === fmt);
      if (!arr.length) return null;
      const fRevs = arr.flatMap((s) => s._revs);
      const fLow = fRevs.filter((r) => r.rating <= 2).length;
      return {
        format: fmt,
        store_count: arr.length,
        median_lifetime: round(median(arr.map((s) => s.rating).filter((v) => v != null)), 2),
        mean_90d: fRevs.length ? round(fRevs.reduce((a, r) => a + r.rating, 0) / fRevs.length, 2) : null,
        r90_reviews: fRevs.length,
        low_star_share: fRevs.length ? round((fLow / fRevs.length) * 100, 1) : 0,
        avg_health: round(arr.reduce((a, s) => a + s.health_score, 0) / arr.length, 1),
      };
    })
    .filter(Boolean);

  // Review depth diagnostics (5★ vs 1-2★ length & short-review share)
  const fiveRevs = allReviews.filter((r) => r.rating === 5);
  const lowRevs = allReviews.filter((r) => r.rating <= 2);
  const avgLen5 = fiveRevs.length ? Math.round(fiveRevs.reduce((a, r) => a + cleanQuoteText(r.text).length, 0) / fiveRevs.length) : 0;
  const avgLenLow = lowRevs.length ? Math.round(lowRevs.reduce((a, r) => a + cleanQuoteText(r.text).length, 0) / lowRevs.length) : 0;
  const short5Pct = fiveRevs.length ? round((fiveRevs.filter((r) => cleanQuoteText(r.text).length < 25).length / fiveRevs.length) * 100, 1) : 0;
  const empty5Pct = fiveRevs.length ? round((fiveRevs.filter((r) => !cleanQuoteText(r.text)).length / fiveRevs.length) * 100, 1) : 0;
  const staffShoutout5Pct = fiveRevs.length
    ? round((fiveRevs.filter((r) => /\b(thank(s|you)?|good\s+service\s+by|helped\s+by|assisted\s+by|service\s+by|nice\s+behaviour\s+by)\b/i.test(r.text || '')).length / fiveRevs.length) * 100, 1)
    : 0;

  const retailFmt = formatBreakdown.find((f) => f.format === 'Retail Store');
  const kioskFmt = formatBreakdown.find((f) => f.format === 'Metro Kiosk');
  const kioskLowRatio = retailFmt && kioskFmt && retailFmt.low_star_share > 0
    ? round(kioskFmt.low_star_share / retailFmt.low_star_share, 1)
    : null;

  const payload = {
    meta: {
      scope: 'Pan-India Cashify Store Health Census (Last 90 Days)',
      snapshot_date: snapshotDate,
      cutoff_date: reviewsPayload.meta.cutoff_date,
      generated_at: new Date().toISOString(),
      total_stores: computedStores.length,
      unique_cities: new Set(computedStores.map((s) => s.city)).size,
      unique_metros: metros.length,
      unique_states: new Set(computedStores.map((s) => s.state)).size,
      stores_with_90d_reviews: computedStores.filter((s) => s.r90_count > 0).length,
      stores_with_falling_min: computedStores.filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D).length,
      max_reviews_cap_used: reviewsPayload.meta.max_reviews_per_store,
      total_90d_reviews: total90dReviews,
      total_lifetime_reviews: totalLifetimeReviews,
      keyword_tagged_reviews: keywordMatched,
      llm_classified_reviews: llmFromCache + llmFresh,
      llm_model: GEMINI_API_KEY ? GEMINI_MODEL : null,
      falling_min_recent_reviews: FALLING_MIN_RECENT_90D,
      new_store_min_reviews_to_flag: NEW_STORE_MIN_REVIEWS_TO_FLAG,
      privacy_guarantee: 'Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored.',
    },
    summary: {
      median_lifetime_rating: nationalMedianLifetime,
      median_90d_store_rating: median90dStoreRating,
      avg_90d_rating: avg90dRating,
      national_90d_delta: avg90dRating != null && nationalMedianLifetime != null ? round(avg90dRating - nationalMedianLifetime, 2) : null,
      true_low_star_share_90d: total90dReviews > 0 ? round((total90dLow / total90dReviews) * 100, 1) : 0,
      low_star_count_90d: total90dLow,
      low_star_reply_rate: lowStarTotalRevs > 0 ? round((lowStarRepliedRevs / lowStarTotalRevs) * 100, 1) : 0,
      five_star_reply_rate: fiveStarTotalRevs > 0 ? round((fiveStarRepliedRevs / fiveStarTotalRevs) * 100, 1) : 0,
      low_star_replied_count: lowStarRepliedRevs,
      five_star_replied_count: fiveStarRepliedRevs,
      five_star_total_count: fiveStarTotalRevs,
      median_health_score: round(median(computedStores.map((s) => s.health_score)), 1),
      avg_health_score: round(computedStores.reduce((a, b) => a + b.health_score, 0) / computedStores.length, 1),
      stores_dropping: fallingCandidates.length,
      stores_eligible_falling: computedStores.filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D).length,
      health_distribution: {
        critical: computedStores.filter((s) => s.health_band === 'critical').length,
        watch: computedStores.filter((s) => s.health_band === 'watch').length,
        healthy: computedStores.filter((s) => s.health_band === 'healthy').length,
        strong: computedStores.filter((s) => s.health_band === 'strong').length,
      },
      review_depth: {
        avg_len_5star: avgLen5,
        avg_len_lowstar: avgLenLow,
        length_ratio_low_vs_5: avgLen5 > 0 ? round(avgLenLow / avgLen5, 1) : null,
        short_5star_under_25_pct: short5Pct,
        empty_5star_pct: empty5Pct,
        staff_shoutout_5star_pct: staffShoutout5Pct,
      },
      kiosk_vs_retail_low_star_ratio: kioskLowRatio,
    },
    themes: THEMES.map((t) => ({ id: t.id, label: t.label, line: t.line })),
    theme_breakdown: themeBreakdown,
    theme_quotes: quotesByTheme,
    format_breakdown: formatBreakdown,
    weekly_trend: weeklyTrend,
    metros,
    falling_fastest: fallingFastest,
    stores: computedStores.map(({ _revs, ...rest }) => rest),
  };

  fs.writeFileSync(path.join(DATA_DIR, 'dashboard-data.json'), JSON.stringify(payload));
  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `dashboard-${snapshotDate}.json`), JSON.stringify(payload));

  console.log('\n[3-tag-and-compute] COMPLETE:');
  console.log(`  - Verified Cashify stores:   ${payload.meta.total_stores} across ${payload.meta.unique_cities} cities / ${payload.meta.unique_states} states`);
  console.log(`  - Last-90d reviews scraped:  ${total90dReviews} (stores with >=1 rev: ${payload.meta.stores_with_90d_reviews})`);
  console.log(`  - Lifetime vs 90d avg:       ${nationalMedianLifetime}★ median -> ${avg90dRating}★ 90d mean (${payload.summary.national_90d_delta}★)`);
  console.log(`  - 90d 1-2★ share:            ${payload.summary.true_low_star_share_90d}% (${total90dLow} reviews)`);
  console.log(`  - Owner reply rate:          1-2★ = ${payload.summary.low_star_reply_rate}% (${lowStarRepliedRevs}/${lowStarTotalRevs}) vs 5★ = ${payload.summary.five_star_reply_rate}% (${fiveStarRepliedRevs}/${fiveStarTotalRevs})`);
  console.log(`  - Gemini tagged reviews:     ${payload.meta.llm_classified_reviews} | Keyword tagged: ${keywordMatched}`);
  console.log(`  - Falling Fastest (>=${FALLING_MIN_RECENT_90D} rev): ${fallingCandidates.length} / ${payload.summary.stores_eligible_falling} eligible`);
  console.log(`  - Top 90d themes:            ${themeBreakdown.slice(0, 5).map((t) => `${t.label} (${t.count})`).join(', ')}`);
  console.log('\n  Top 8 Metro Clusters (Lifetime Med -> 90d Mean | 1-2★% | Top Theme):');
  for (const m of metros.slice(0, 8)) {
    console.log(`    ${m.metro.padEnd(18)} ${String(m.store_count).padStart(2)} stores | ${m.median_lifetime_rating}★ -> ${m.mean_90d_rating}★ (${m.delta_mean_vs_lifetime}) | 1-2★ ${m.low_star_share}% | n=${m.r90_reviews} | ${m.top_themes[0]?.label || '—'}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
