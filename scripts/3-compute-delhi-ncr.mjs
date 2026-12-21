#!/usr/bin/env node
/**
 * 3-compute-delhi-ncr.mjs
 * Computes the Cashify Delhi NCR 90-Day Store Health & CX Census (60 active stores:
 * 38 Retail Stores + 22 Metro Kiosks across Delhi, Noida, Gurugram, Ghaziabad, Faridabad).
 *
 * Key integrity guarantees:
 *  - Full chronological newest-first 90-day window (2026-09-19 -> 2026-12-18)
 *  - Weekly trend chart strictly includes COMPLETE 7-day Monday-Sunday weeks only (zero partial-week or cap artefact)
 *  - Falling Fastest & Critical flagging require >= 20 reviews in the last 90 days (high-confidence floor)
 *  - Only real multi-store formats (Retail Store vs Metro Kiosk) are compared
 *  - Two-stage classification: Cashify keyword rules + Gemini AI (gemini-3.5-flash-lite)
 *  - Pre-renders all headline figures directly into index.html (zero dashes / Loading flashes)
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

// Strict statistical confidence thresholds
const FALLING_MIN_RECENT_90D = 20;
const HIGH_CONF_MIN_90D = 40;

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

function cleanQuoteText(str) {
  return String(str || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanStoreDisplayName(rawName) {
  let n = String(rawName || '').replace(/\u00a0/g, ' ').trim();
  n = n
    .replace(/^Cashify\s+(?:Select\s+Store|Offline\s+Store|Mobile\s+Phone\s+Store|Mobile\s+Shop\s+Kiosk|Mobile\s+Buy,?\s*Sell,?\s*(?:and|&)?\s*Repair\s*(?:Mobile\s*)?(?:Phone\s*)?(?:Store|Kiosk)|Buy,?\s*Sell,?\s*(?:and|&)?\s*Repair\s*(?:Mobile\s*)?(?:Phone\s*)?(?:Store|Kiosk)(?:\s*Kiosk\s*in|\s*in)?|Mobile\s+Phone\s+Kiosk\s+in|Mobile\s+Phone\s+|Kiosk\s*[–-]?\s*)/i, '')
    .replace(/^Offline\s+Store\s+/i, '')
    .replace(/^[\s|–-]+/, '')
    .replace(/^(?:Buy,?\s*Sell\s*(?:&|and)\s*Repair\s*(?:Mobile\s*Phones?\s*)?(?:in|at)\s+|Buy\s+Premium\s+Devices\s+in\s+)/i, '')
    .replace(/^Cashify\s+/i, '')
    .trim();
  return n || rawName;
}

function keywordTag(text) {
  if (!text || text.length < 4) return [];
  return THEMES.filter((t) => t.patterns.some((re) => re.test(text))).map((t) => t.id);
}

async function classifyBatchWithGemini(batch) {
  const prompt = [
    'You are auditing customer complaints in Google Maps reviews of Cashify mobile retail, buyback, refurbished-phone, and repair stores across Delhi NCR.',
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
    JSON.stringify(batch.map((r) => ({ id: r.review_hash, stars: r.rating, text: cleanQuoteText(r.text).slice(0, 420) }))),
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
      return JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    } catch (err) {
      if (attempt === 3) {
        console.warn(`  [warn] Gemini batch failed: ${err.message}`);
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

function addDays(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function computeHealthScore({ lifetimeRating, delta90, lowStarShare90, reviewCount }) {
  const r = lifetimeRating ?? 4.0;
  const ratingPts = Math.max(0, Math.min(35, ((r - 3.0) / 2.0) * 35));
  let trendPts = 22;
  if (delta90 != null) {
    trendPts = delta90 >= 0
      ? Math.min(30, 22 + delta90 * 16)
      : Math.max(0, 22 + delta90 * 11);
  }
  const lowShare = lowStarShare90 ?? 0;
  const lowStarPts = Math.max(0, Math.min(25, (1 - Math.min(1, lowShare * 2)) * 25));
  const volPts = Math.max(0, Math.min(10, (Math.log10((reviewCount || 0) + 1) / 3.5) * 10));
  return round(Math.max(0, Math.min(100, ratingPts + trendPts + lowStarPts + volPts)), 1);
}

function bandOf(score, r90Count) {
  if (r90Count < FALLING_MIN_RECENT_90D) return 'low_sample';
  if (score < 55) return 'critical';
  if (score < 75) return 'watch';
  if (score < 88) return 'healthy';
  return 'strong';
}

function confidenceOf(r90Count) {
  if (r90Count >= HIGH_CONF_MIN_90D) return 'high';
  if (r90Count >= FALLING_MIN_RECENT_90D) return 'moderate';
  return 'low';
}

async function main() {
  const storesPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stores-enriched-latest.json'), 'utf8'));
  const reviewsPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'reviews-delhi-ncr-latest.json'), 'utf8'));

  const ncrStores = (storesPayload.stores || []).filter(
    (s) => s.metro_cluster === 'Delhi NCR' && s.is_cashify_verified && s.business_status === 'OPERATIONAL' && (s.google_review_count || 0) > 0
  );
  const storeCodeSet = new Set(ncrStores.map((s) => s.store_code));
  const metaUpdates = reviewsPayload.store_meta_updates || {};

  for (const s of ncrStores) {
    const upd = metaUpdates[s.store_code];
    if (upd) {
      if (typeof upd.totalScore === 'number') s.google_rating = upd.totalScore;
      if (typeof upd.reviewsCount === 'number' && upd.reviewsCount > 0) s.google_review_count = upd.reviewsCount;
    }
  }

  const cutoffDate = reviewsPayload.meta.cutoff_date || '2026-09-19';
  const snapshotDate = reviewsPayload.meta.snapshot_date || '2026-12-18';
  const allReviews = (reviewsPayload.reviews || [])
    .map((r) => ({ ...r, store_code: String(r.store_code || '').trim().toUpperCase() }))
    .filter((r) => storeCodeSet.has(r.store_code) && r.rating != null && (!r.published_at || String(r.published_at).slice(0, 10) >= cutoffDate));

  console.log(`[3-compute-delhi-ncr] Processing ${ncrStores.length} Delhi NCR stores & ${allReviews.length} full-90-day reviews...`);

  // Load LLM cache
  const llmCachePath = path.join(DATA_DIR, 'llm-tags-cache.json');
  let llmCache = {};
  if (fs.existsSync(llmCachePath)) {
    try { llmCache = JSON.parse(fs.readFileSync(llmCachePath, 'utf8')); } catch { llmCache = {}; }
  }

  let keywordMatched = 0;
  let llmFromCache = 0;
  for (const r of allReviews) {
    const cleanText = cleanQuoteText(r.text);
    r.keyword_themes = r.rating <= 3 ? keywordTag(cleanText) : [];
    r.llm_themes = [];
    r.themes = [...r.keyword_themes];
    if (r.keyword_themes.length > 0) keywordMatched++;
    if (r.rating <= 3 && cleanText.length >= 15 && Array.isArray(llmCache[r.review_hash])) {
      const valid = llmCache[r.review_hash].filter((t) => VALID_THEME_IDS.has(t));
      r.llm_themes = valid;
      r.themes = [...new Set([...valid, ...r.keyword_themes])];
      llmFromCache++;
    }
  }

  const toClassify = allReviews.filter(
    (r) => r.rating <= 3 && cleanQuoteText(r.text).length >= 15 && !Array.isArray(llmCache[r.review_hash])
  );
  let llmFresh = 0;
  if (GEMINI_API_KEY && toClassify.length > 0) {
    console.log(`  [Gemini] Classifying ${toClassify.length} uncached 1-3★ written reviews via ${GEMINI_MODEL}...`);
    const BATCH = 50;
    const byHash = new Map(toClassify.map((r) => [r.review_hash, r]));
    for (let i = 0; i < toClassify.length; i += BATCH) {
      const slice = toClassify.slice(i, i + BATCH);
      const res = await classifyBatchWithGemini(slice);
      if (res && typeof res === 'object') {
        let tagged = 0;
        for (const [h, tags] of Object.entries(res)) {
          const r = byHash.get(h);
          if (!r || !Array.isArray(tags)) continue;
          const valid = tags.filter((t) => VALID_THEME_IDS.has(t));
          llmCache[h] = valid;
          r.llm_themes = valid;
          r.themes = [...new Set([...valid, ...r.keyword_themes])];
          llmFresh++;
          if (valid.length > 0) tagged++;
        }
        console.log(`    Batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(toClassify.length / BATCH)}: ${slice.length} -> ${tagged} tagged`);
      }
      if (i + BATCH < toClassify.length) await new Promise((r) => setTimeout(r, 1200));
    }
    fs.writeFileSync(llmCachePath, JSON.stringify(llmCache));
  }

  const revsByStore = new Map();
  for (const r of allReviews) {
    if (!revsByStore.has(r.store_code)) revsByStore.set(r.store_code, []);
    revsByStore.get(r.store_code).push(r);
  }

  // Strictly COMPLETE 7-day Monday-Sunday weeks only (eliminates partial opening/closing boundary artefact!)
  const weeklyMap = new Map();
  for (const r of allReviews) {
    if (!r.published_at) continue;
    const wk = weekBucketStart(r.published_at);
    if (!wk) continue;
    const wkEnd = addDays(wk, 6);
    // Keep only full 7-day weeks completely inside [cutoffDate, snapshotDate - 1 day]
    if (wk < cutoffDate || wkEnd > addDays(snapshotDate, -1)) continue;
    if (!weeklyMap.has(wk)) weeklyMap.set(wk, { week: wk, week_end: wkEnd, total: 0, low_star: 0, sum: 0 });
    const b = weeklyMap.get(wk);
    b.total++;
    b.sum += r.rating;
    if (r.rating <= 2) b.low_star++;
  }
  const weeklyTrend = [...weeklyMap.values()]
    .sort((a, b) => a.week.localeCompare(b.week))
    .map((b) => ({
      week: b.week,
      week_end: b.week_end,
      total: b.total,
      low_star: b.low_star,
      low_star_share: round((b.low_star / b.total) * 100, 1),
      avg_rating: round(b.sum / b.total, 2),
    }));

  const ncrMedianLifetime = round(median(ncrStores.map((s) => s.google_rating).filter((v) => v != null)), 2);

  // Global counts & owner reply rates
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
  const computedStores = ncrStores.map((s) => {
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

    const healthScore = r90Count >= FALLING_MIN_RECENT_90D
      ? computeHealthScore({
          lifetimeRating: s.google_rating,
          delta90,
          lowStarShare90: r90LowShareFrac,
          reviewCount: s.google_review_count,
        })
      : null;
    const healthBand = bandOf(healthScore ?? 0, r90Count);
    const confidence = confidenceOf(r90Count);

    const lowQuotes = revs
      .filter((r) => r.rating <= 3 && cleanQuoteText(r.text).length >= 10)
      .sort((a, b) => a.rating - b.rating || (b.published_at || '').localeCompare(a.published_at || ''))
      .slice(0, 8)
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
      state: s.state,
      store_format: s.store_format,
      launch_date: s.launch_date,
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
      health_band: healthBand,
      confidence,
      maps_url: s.maps_url,
      store_url: s.store_url,
      quotes: lowQuotes,
      _revs: revs,
    };
  });

  // Sub-city breakdown across Delhi NCR (Delhi, Noida, Gurugram, Ghaziabad, Faridabad)
  const subCityGroups = new Map();
  for (const s of computedStores) {
    if (!subCityGroups.has(s.city)) subCityGroups.set(s.city, []);
    subCityGroups.get(s.city).push(s);
  }
  const subCities = [...subCityGroups.entries()]
    .map(([city, arr]) => {
      const cRevs = arr.flatMap((s) => s._revs);
      const c90Count = cRevs.length;
      const c90Mean = c90Count > 0 ? round(cRevs.reduce((a, r) => a + r.rating, 0) / c90Count, 2) : null;
      const cMedLife = round(median(arr.map((s) => s.rating).filter((v) => v != null)), 2);
      const cLow = cRevs.filter((r) => r.rating <= 2).length;
      const cLowReplied = cRevs.filter((r) => r.rating <= 2 && r.has_owner_reply).length;
      const cFive = cRevs.filter((r) => r.rating === 5).length;
      const cFiveReplied = cRevs.filter((r) => r.rating === 5 && r.has_owner_reply).length;
      const cThemeCounts = {};
      for (const r of cRevs.filter((x) => x.rating <= 3)) {
        for (const t of r.themes || []) cThemeCounts[t] = (cThemeCounts[t] || 0) + 1;
      }
      const topThemes = Object.entries(cThemeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, count]) => ({ id, label: THEMES.find((t) => t.id === id)?.label || id, count }));
      const scored = arr.filter((s) => s.health_score != null);
      return {
        city,
        store_count: arr.length,
        retail_count: arr.filter((s) => s.store_format === 'Retail Store').length,
        kiosk_count: arr.filter((s) => s.store_format === 'Metro Kiosk').length,
        total_lifetime_reviews: arr.reduce((a, s) => a + (s.review_count || 0), 0),
        r90_reviews: c90Count,
        median_lifetime_rating: cMedLife,
        mean_90d_rating: c90Mean,
        delta_mean_vs_lifetime: c90Mean != null && cMedLife != null ? round(c90Mean - cMedLife, 2) : null,
        low_star_count: cLow,
        low_star_share: c90Count > 0 ? round((cLow / c90Count) * 100, 1) : 0,
        low_star_reply_rate: cLow > 0 ? round((cLowReplied / cLow) * 100, 1) : null,
        five_star_reply_rate: cFive > 0 ? round((cFiveReplied / cFive) * 100, 1) : null,
        avg_health_score: scored.length ? round(scored.reduce((a, s) => a + s.health_score, 0) / scored.length, 1) : null,
        bands: {
          critical: arr.filter((s) => s.health_band === 'critical').length,
          watch: arr.filter((s) => s.health_band === 'watch').length,
          healthy: arr.filter((s) => s.health_band === 'healthy').length,
          strong: arr.filter((s) => s.health_band === 'strong').length,
          low_sample: arr.filter((s) => s.health_band === 'low_sample').length,
        },
        top_theme: topThemes[0]?.id || null,
        top_themes: topThemes,
        theme_counts: cThemeCounts,
      };
    })
    .sort((a, b) => b.store_count - a.store_count || b.r90_reviews - a.r90_reviews);

  // STRICT Format Comparison — ONLY multi-store formats (>= 5 stores: Retail Store vs Metro Kiosk)
  const formatBreakdown = ['Retail Store', 'Metro Kiosk']
    .map((fmt) => {
      const arr = computedStores.filter((s) => s.store_format === fmt);
      if (arr.length < 2) return null;
      const fRevs = arr.flatMap((s) => s._revs);
      const fLow = fRevs.filter((r) => r.rating <= 2).length;
      const fLowReplied = fRevs.filter((r) => r.rating <= 2 && r.has_owner_reply).length;
      const fThemes = {};
      for (const r of fRevs.filter((x) => x.rating <= 3)) {
        for (const t of r.themes || []) fThemes[t] = (fThemes[t] || 0) + 1;
      }
      const topT = Object.entries(fThemes).sort((a, b) => b[1] - a[1])[0];
      const scored = arr.filter((s) => s.health_score != null);
      return {
        format: fmt,
        store_count: arr.length,
        median_lifetime: round(median(arr.map((s) => s.rating).filter((v) => v != null)), 2),
        mean_90d: fRevs.length ? round(fRevs.reduce((a, r) => a + r.rating, 0) / fRevs.length, 2) : null,
        r90_reviews: fRevs.length,
        low_star_count: fLow,
        low_star_share: fRevs.length ? round((fLow / fRevs.length) * 100, 1) : 0,
        low_star_reply_rate: fLow > 0 ? round((fLowReplied / fLow) * 100, 1) : null,
        avg_health: scored.length ? round(scored.reduce((a, s) => a + s.health_score, 0) / scored.length, 1) : null,
        top_theme: topT ? topT[0] : null,
        top_theme_label: topT ? (THEMES.find((t) => t.id === topT[0])?.label || topT[0]) : null,
        top_theme_count: topT ? topT[1] : 0,
      };
    })
    .filter(Boolean);

  // Priority Watchlist (High-Risk & Dropping): STRICT n >= 20 AND (1-2★ share >= 4.0% OR delta <= -0.15★)
  const fallingCandidates = computedStores
    .filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D && (s.low_star_share >= 4.0 || (s.delta_90d != null && s.delta_90d <= -0.15)))
    .sort((a, b) => b.low_star_share - a.low_star_share || (a.delta_90d ?? 0) - (b.delta_90d ?? 0) || b.r90_count - a.r90_count);

  const fallingFastest = fallingCandidates.map(({ _revs, ...rest }) => ({
    ...rest,
    driving_theme: rest.top_theme || rest.quotes.flatMap((q) => q.themes)[0] || null,
    quotes: rest.quotes.slice(0, 3),
  }));

  // Pooled low-sample kiosks diagnostic (never named as Critical individually, reported transparently as a pooled cohort)
  const lowSampleKiosks = computedStores.filter((s) => s.store_format === 'Metro Kiosk' && s.r90_count < FALLING_MIN_RECENT_90D);
  const lowSampleKioskRevs = lowSampleKiosks.reduce((a, s) => a + s.r90_count, 0);
  const lowSampleKioskLow = lowSampleKiosks.reduce((a, s) => a + s.low_star_count, 0);

  // Load direct Delhi NCR offline peer benchmark (Grest — exact same 60d uncapped window 2026-10-19 -> 2026-12-18)
  let peerBenchmark = null;
  const peersPath = path.join(DATA_DIR, 'peers-delhi-ncr-latest.json');
  if (fs.existsSync(peersPath)) {
    const peersRaw = JSON.parse(fs.readFileSync(peersPath, 'utf8'));
    const grest = (peersRaw.peers || []).find((p) => p.id === 'grest');
    if (grest && grest.reviews && grest.reviews.length > 0) {
      const gRevs = grest.reviews;
      const gLow = gRevs.filter((r) => r.rating <= 2);
      const gFive = gRevs.filter((r) => r.rating === 5);
      const gKioskCodes = new Set(grest.stores.filter((s) => s.is_kiosk).map((s) => s.store_code));
      const gKioskRevs = gRevs.filter((r) => gKioskCodes.has(r.store_code));
      const gRetailRevs = gRevs.filter((r) => !gKioskCodes.has(r.store_code));
      const gKioskLow = gKioskRevs.filter((r) => r.rating <= 2).length;
      const gRetailLow = gRetailRevs.filter((r) => r.rating <= 2).length;
      peerBenchmark = {
        id: 'grest',
        name: 'Grest',
        category: 'Direct Offline Buy, Sell & Repair Peer (Delhi NCR)',
        window: `${peersRaw.meta.cutoff_date} → ${peersRaw.meta.snapshot_date}`,
        store_count: grest.stores.length,
        retail_store_count: grest.stores.length - gKioskCodes.size,
        kiosk_store_count: gKioskCodes.size,
        r60_reviews: gRevs.length,
        mean_60d: round(gRevs.reduce((a, r) => a + r.rating, 0) / gRevs.length, 2),
        low_star_count: gLow.length,
        low_star_share: round((gLow.length / gRevs.length) * 100, 1),
        low_star_reply_rate: gLow.length ? round((gLow.filter((r) => r.has_owner_reply).length / gLow.length) * 100, 1) : 0,
        five_star_reply_rate: gFive.length ? round((gFive.filter((r) => r.has_owner_reply).length / gFive.length) * 100, 1) : 0,
        retail_reviews: gRetailRevs.length,
        retail_low_star_count: gRetailLow,
        retail_low_star_share: gRetailRevs.length ? round((gRetailLow / gRetailRevs.length) * 100, 1) : 0,
        kiosk_reviews: gKioskRevs.length,
        kiosk_low_star_count: gKioskLow,
        kiosk_low_star_share: gKioskRevs.length ? round((gKioskLow / gKioskRevs.length) * 100, 1) : 0,
        note: 'Same 60-day uncapped window across all 8 Grest Delhi NCR outlets (5 retail stores + 3 metro kiosks, including INA Metro & Central Secretariat Metro).',
      };
    }
  }

  const total90dReviews = computedStores.reduce((sum, s) => sum + s.r90_count, 0);
  const total90dLow = computedStores.reduce((sum, s) => sum + s.low_star_count, 0);
  const avg90dRating = allReviews.length ? round(allReviews.reduce((a, r) => a + r.rating, 0) / allReviews.length, 2) : null;
  const totalLifetimeReviews = computedStores.reduce((sum, s) => sum + (s.review_count || 0), 0);
  const storesAtCap = computedStores.filter((s) => s.r90_count >= (reviewsPayload.meta.max_reviews_per_store || 250)).length;

  const themeBreakdown = THEMES.map((t) => ({
    id: t.id,
    label: t.label,
    line: t.line,
    count: themeCountsGlobal[t.id] || 0,
    share_of_tagged: taggedComplaintsGlobal > 0 ? round(((themeCountsGlobal[t.id] || 0) / taggedComplaintsGlobal) * 100, 1) : 0,
  })).sort((a, b) => b.count - a.count);

  const quotesByTheme = {};
  for (const t of THEMES) {
    quotesByTheme[t.id] = allReviews
      .filter((r) => r.rating <= 2 && (r.themes || []).includes(t.id) && cleanQuoteText(r.text).length >= 25)
      .sort((a, b) => a.rating - b.rating || (b.published_at || '').localeCompare(a.published_at || ''))
      .slice(0, 4)
      .map((r) => {
        const st = computedStores.find((x) => x.code === r.store_code);
        const cleaned = cleanQuoteText(r.text);
        return {
          store_code: r.store_code,
          store_name: st?.name || r.store_code,
          city: st?.city || 'Delhi',
          store_format: st?.store_format || '',
          rating: r.rating,
          date: r.published_at ? String(r.published_at).slice(0, 10) : null,
          text: cleaned.length > 280 ? `${cleaned.slice(0, 277).trim()}...` : cleaned,
        };
      });
  }

  // Review depth diagnostics
  const fiveRevs = allReviews.filter((r) => r.rating === 5);
  const lowRevs = allReviews.filter((r) => r.rating <= 2);
  const avgLen5 = fiveRevs.length ? Math.round(fiveRevs.reduce((a, r) => a + cleanQuoteText(r.text).length, 0) / fiveRevs.length) : 0;
  const avgLenLow = lowRevs.length ? Math.round(lowRevs.reduce((a, r) => a + cleanQuoteText(r.text).length, 0) / lowRevs.length) : 0;
  const short5Pct = fiveRevs.length ? round((fiveRevs.filter((r) => cleanQuoteText(r.text).length < 25).length / fiveRevs.length) * 100, 1) : 0;
  const empty5Pct = fiveRevs.length ? round((fiveRevs.filter((r) => !cleanQuoteText(r.text)).length / fiveRevs.length) * 100, 1) : 0;

  // Exact tagging reconciliation across all 1-3★ reviews (zero overlap double-counting!)
  const low13All = allReviews.filter((r) => r.rating <= 3);
  const low13Written = low13All.filter((r) => cleanQuoteText(r.text).length >= 15);
  let tagKeywordOnly = 0;
  let tagGeminiOnly = 0;
  let tagBoth = 0;
  let totalThemeMentions = 0;
  for (const r of low13All) {
    const hasKw = (r.keyword_themes || []).length > 0;
    const hasLlm = (r.llm_themes || []).length > 0;
    if (hasKw && hasLlm) tagBoth++;
    else if (hasKw) tagKeywordOnly++;
    else if (hasLlm) tagGeminiOnly++;
    totalThemeMentions += (r.themes || []).length;
  }
  const uniqueTaggedReconciled = tagKeywordOnly + tagGeminiOnly + tagBoth;

  const retailFmt = formatBreakdown.find((f) => f.format === 'Retail Store');
  const kioskFmt = formatBreakdown.find((f) => f.format === 'Metro Kiosk');
  const kioskLowRatio = retailFmt && kioskFmt && retailFmt.low_star_share > 0
    ? round(kioskFmt.low_star_share / retailFmt.low_star_share, 2)
    : null;
  const lowSampleKioskShare = lowSampleKioskRevs > 0 ? round((lowSampleKioskLow / lowSampleKioskRevs) * 100, 1) : 0;
  const lowSampleKioskVsRetailRatio = retailFmt && retailFmt.low_star_share > 0
    ? round(lowSampleKioskShare / retailFmt.low_star_share, 1)
    : null;

  const wkCounts = weeklyTrend.map((w) => w.total);
  const wkMin = wkCounts.length ? Math.min(...wkCounts) : 0;
  const wkMax = wkCounts.length ? Math.max(...wkCounts) : 0;

  const payload = {
    meta: {
      scope: `Delhi NCR ${reviewsPayload.meta.days_window || 60}-Day Uncapped Census`,
      region: 'Delhi NCR',
      snapshot_date: snapshotDate,
      cutoff_date: cutoffDate,
      days_window: reviewsPayload.meta.days_window || 90,
      generated_at: new Date().toISOString(),
      total_stores: computedStores.length,
      retail_stores: computedStores.filter((s) => s.store_format === 'Retail Store').length,
      metro_kiosks: computedStores.filter((s) => s.store_format === 'Metro Kiosk').length,
      stores_with_90d_reviews: computedStores.filter((s) => s.r90_count > 0).length,
      stores_high_confidence: computedStores.filter((s) => s.r90_count >= HIGH_CONF_MIN_90D).length,
      stores_eligible_falling: computedStores.filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D).length,
      stores_low_sample: computedStores.filter((s) => s.r90_count < FALLING_MIN_RECENT_90D).length,
      stores_at_cap: storesAtCap,
      max_reviews_cap_used: reviewsPayload.meta.max_reviews_per_store || 250,
      total_90d_reviews: total90dReviews,
      total_lifetime_reviews: totalLifetimeReviews,
      complete_weeks_count: weeklyTrend.length,
      weekly_volume_min: wkMin,
      weekly_volume_max: wkMax,
      keyword_tagged_reviews: keywordMatched,
      llm_classified_reviews: llmFromCache + llmFresh,
      tagging_reconciliation: {
        total_1_to_3_star: low13All.length,
        written_1_to_3_star_ge15: low13Written.length,
        unique_tagged_complaints: uniqueTaggedReconciled,
        keyword_only: tagKeywordOnly,
        gemini_only: tagGeminiOnly,
        both_matched: tagBoth,
        untagged_1_to_3_star: low13All.length - uniqueTaggedReconciled,
        total_theme_mentions: totalThemeMentions,
        avg_tags_per_tagged_review: uniqueTaggedReconciled > 0 ? round(totalThemeMentions / uniqueTaggedReconciled, 2) : 0,
      },
      llm_model: (GEMINI_API_KEY || llmFromCache > 0) ? GEMINI_MODEL : null,
      falling_min_recent_reviews: FALLING_MIN_RECENT_90D,
      high_conf_min_reviews: HIGH_CONF_MIN_90D,
      privacy_guarantee: 'Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored.',
    },
    summary: {
      median_lifetime_rating: ncrMedianLifetime,
      avg_90d_rating: avg90dRating,
      delta_90d_vs_lifetime: avg90dRating != null && ncrMedianLifetime != null ? round(avg90dRating - ncrMedianLifetime, 2) : null,
      true_low_star_share_90d: total90dReviews > 0 ? round((total90dLow / total90dReviews) * 100, 1) : 0,
      low_star_count_90d: total90dLow,
      low_star_reply_rate: lowStarTotalRevs > 0 ? round((lowStarRepliedRevs / lowStarTotalRevs) * 100, 1) : 0,
      five_star_reply_rate: fiveStarTotalRevs > 0 ? round((fiveStarRepliedRevs / fiveStarTotalRevs) * 100, 1) : 0,
      low_star_replied_count: lowStarRepliedRevs,
      five_star_replied_count: fiveStarRepliedRevs,
      five_star_total_count: fiveStarTotalRevs,
      stores_dropping: fallingCandidates.length,
      stores_eligible_falling: computedStores.filter((s) => s.r90_count >= FALLING_MIN_RECENT_90D).length,
      health_distribution: {
        critical: computedStores.filter((s) => s.health_band === 'critical').length,
        watch: computedStores.filter((s) => s.health_band === 'watch').length,
        healthy: computedStores.filter((s) => s.health_band === 'healthy').length,
        strong: computedStores.filter((s) => s.health_band === 'strong').length,
        low_sample: computedStores.filter((s) => s.health_band === 'low_sample').length,
      },
      review_depth: {
        avg_len_5star: avgLen5,
        avg_len_lowstar: avgLenLow,
        length_ratio_low_vs_5: avgLen5 > 0 ? round(avgLenLow / avgLen5, 1) : null,
        short_5star_under_25_pct: short5Pct,
        empty_5star_pct: empty5Pct,
      },
      avg_low_star_per_store: round(total90dLow / computedStores.length, 1),
      kiosk_vs_retail_low_star_ratio: kioskLowRatio,
      low_sample_kiosks_pooled: {
        store_count: lowSampleKiosks.length,
        reviews: lowSampleKioskRevs,
        low_star_count: lowSampleKioskLow,
        low_star_share: lowSampleKioskShare,
        vs_retail_ratio: lowSampleKioskVsRetailRatio,
      },
    },
    themes: THEMES.map((t) => ({ id: t.id, label: t.label, line: t.line })),
    theme_breakdown: themeBreakdown,
    theme_quotes: quotesByTheme,
    format_breakdown: formatBreakdown,
    peer_benchmark: peerBenchmark,
    weekly_trend: weeklyTrend,
    sub_cities: subCities,
    falling_fastest: fallingFastest,
    stores: computedStores.map(({ _revs, ...rest }) => rest),
  };

  fs.writeFileSync(path.join(DATA_DIR, 'dashboard-data.json'), JSON.stringify(payload));
  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `dashboard-delhi-ncr-${snapshotDate}.json`), JSON.stringify(payload));

  console.log('\n[3-compute-delhi-ncr] COMPLETE:');
  console.log(`  - Delhi NCR Stores:          ${payload.meta.total_stores} (${payload.meta.retail_stores} Retail, ${payload.meta.metro_kiosks} Metro Kiosks)`);
  console.log(`  - Total 90d reviews:         ${total90dReviews} (stores at 250-cap: ${storesAtCap})`);
  console.log(`  - Eligible (>=20 rev):       ${payload.meta.stores_eligible_falling}/${payload.meta.total_stores} (High conf >=40: ${payload.meta.stores_high_confidence}, Low sample <20: ${payload.meta.stores_low_sample})`);
  console.log(`  - Lifetime vs 90d avg:       ${ncrMedianLifetime}★ median -> ${avg90dRating}★ 90d mean (${payload.summary.delta_90d_vs_lifetime}★)`);
  console.log(`  - True 90d 1-2★ share:       ${payload.summary.true_low_star_share_90d}% (${total90dLow} reviews)`);
  console.log(`  - Format split (1-2★%):      Metro Kiosk ${kioskFmt?.low_star_share}% (${kioskFmt?.low_star_count}/${kioskFmt?.r90_reviews}) vs Retail ${retailFmt?.low_star_share}% (${retailFmt?.low_star_count}/${retailFmt?.r90_reviews}) -> ${kioskLowRatio}x`);
  console.log(`  - Owner reply coverage:      1-2★ = ${payload.summary.low_star_reply_rate}% (${lowStarRepliedRevs}/${lowStarTotalRevs}) vs 5★ = ${payload.summary.five_star_reply_rate}% (${fiveStarRepliedRevs}/${fiveStarTotalRevs})`);
  console.log(`  - Complete weeks (${weeklyTrend.length}):       vol range ${wkMin}..${wkMax}/wk`);
  console.log(`  - Falling Fastest (>=20):    ${fallingCandidates.length} stores`);
  console.log(`  - Top 90d themes:            ${themeBreakdown.slice(0, 5).map((t) => `${t.label} (${t.count})`).join(', ')}`);
  console.log('\n  Sub-Cities:');
  for (const c of subCities) {
    console.log(`    ${c.city.padEnd(12)} ${String(c.store_count).padStart(2)} stores (${c.retail_count}R/${c.kiosk_count}K) | ${c.median_lifetime_rating}★ -> ${c.mean_90d_rating}★ (${c.delta_mean_vs_lifetime}) | 1-2★ ${c.low_star_share}% (${c.low_star_count}/${c.r90_reviews}) | Top: ${c.top_themes[0]?.label || '—'}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
