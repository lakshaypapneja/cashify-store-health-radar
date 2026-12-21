# Cashify Delhi NCR — Metro Kiosk CX Audit & 60-Day Store Census

An independent, zero-backend 60-day uncapped CX audit of Cashify’s Delhi NCR offline store network (**59 of 60** operational stores with reviews in the window; `4,325` uncapped reviews; `0` stores capped), with a directional like-for-like benchmark against **Grest** (`8` Delhi NCR stores, `205` reviews, `11` low-star complaints over the exact same `2026-10-19` → `2026-12-18` window) and multi-label **Gemini AI** (`gemini-3.5-flash-lite`) complaint classification.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited or Grest. Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored anywhere in this repository.

---

## Core Thesis: Stores Respond & Beat Peer in Both Formats — Metro Kiosks Are Where the Operational Habit Breaks

1. **Metro Kiosks Fail 2.58× More Often Than Retail Stores (Full `n = 632` Kiosk Population):**
   - **All 22 Cashify Metro Kiosks (`n = 632`):** **`4.9%`** 1–2★ (`31/632`) vs. **38 Cashify Retail Stores (`n = 3,693`):** **`1.9%`** (`69/3,693`) — 14.6% of reviews generating **31% of all NCR 1–2★ complaints**.
   - Within that, the 12 lowest-volume kiosks pooled reach `12.2%` (`6.4×` Retail), noted once on its small base of **14 complaints across 115 reviews**.
2. **Directional Peer Advantage in Both Formats + Verified Reply Discipline (`85%` / `90.7%` vs. Grest’s `0%` / `12.1%`):**
   - Against directional peer **Grest (`n = 205`, 8 NCR stores, 11 low-star complaints)**, Cashify runs at roughly **half Grest’s 1–2★ rate in both formats** — **Retail `1.9%` vs. `3.8%`** (`5/131`) and **Metro Kiosks `4.9%` vs. `8.1%`** (`6/74`, directional) — while replying publicly to **85.0%** of 1–2★ (`85/100`) and **90.7%** of 5★ (`3,754/4,138`) vs. Grest’s **0.0%** (`0/11`) and **12.1%** (`23/190`).
3. **Exact Theme Tagging Reconciliation (Multi-Label, Denominator = `74`):**
   - `113` total 1–3★ reviews (`100` rated 1–2★ + `13` rated 3★) → `79` written (≥15 chars, all evaluated by keywords + Gemini) → **`74` unique tagged 1–3★ complaints** (`43` both + `29` Gemini-only + `2` keyword-only) → **`127` multi-label theme tags** (`1.72` tags/review; shares over `n = 74` sum to `171.8%`).
4. **Statistical Guardrails:**
   - **59 of 60 active stores:** *Janakpuri West Metro* had `0` reviews in the 60-day window.
   - **No weekly low-star slope chart:** Weekly 1–2★ counts were only `18, 10, 14, 11, 11, 7, 17, 9` (too few events for a meaningful weekly trend line), so the dashboard reports pooled 60-day figures instead.
   - **Watchlist floor stated plainly:** `n ≥ 20` reviews AND (`≥4.0%` 1–2★ share — as few as **1 complaint** at `n=20`, e.g., Neelam Chowk `1/20`, or 2 at `n=44` like Hauz Khas — OR a `≥0.15★` drop vs. lifetime). Built as a directional prompt-to-look list.
   - **Small sub-cities marked:** Noida (`7`), Gurugram (`7`), Ghaziabad (`4`), and Faridabad (`3`) are badged *Small Cluster · High Noise*.

---

## Reproduce & Pipeline Architecture

Zero npm dependencies — runs natively on **Node.js 20+** and serves statically with any HTTP server (the live site fetches only `data/dashboard-data.json` and pre-renders all headline figures + initial 30 table rows into `index.html`).

### 5-Stage Pipeline (7 Scripts)

| Stage | Script | Reads | Writes | Env Vars | Runtime | Est. Cost |
|---|---|---|---|---|---|---|
| **1a. Store Discovery** | `scripts/1-scrape-stores.mjs` | `cashify.in/offline-stores` + official store sitemap | `data/stores-latest.json` *(gitignored intermediate)* | None | ~10s | $0 |
| **1b. Places Enrichment** | `scripts/2a-enrich-google-places.mjs` | `data/stores-latest.json` | `data/stores-enriched-latest.json` | `GOOGLE_PLACES_API_KEY` | ~15s | ~$0–$5 *(Google Places free tier)* |
| **2a. Cashify 60d Census** | `scripts/2c-scrape-delhi-ncr-90d.mjs` | `data/stores-enriched-latest.json` | `data/reviews-delhi-ncr-latest.json` | `APIFY_TOKENS` | ~8–10m | ~$3.75 Apify *(60 stores, 4,325 reviews, 0 capped)* |
| **2b. Grest Peer Census** | `scripts/2d-scrape-peers-delhi-ncr.mjs` | Google Places search (Delhi NCR) | `data/peers-delhi-ncr-latest.json` | `GOOGLE_PLACES_API_KEY`, `APIFY_TOKENS` | ~1m | ~$0.40 Apify *(8 stores, 205 reviews, 0 capped)* |
| **3. Tag & Compute** | `scripts/3-compute-delhi-ncr.mjs` | `stores-enriched-latest.json`, `reviews-delhi-ncr-latest.json`, `peers-delhi-ncr-latest.json`, `llm-tags-cache.json` | `data/dashboard-data.json`, `data/llm-tags-cache.json` | `GEMINI_API_KEY` *(optional if using cache)*, `GEMINI_MODEL` | ~3s *(cached)* / ~15s *(fresh)* | <$0.05 Gemini Flash-Lite |
| **4. Static Pre-Render** | `scripts/5-prerender-html.mjs` | `data/dashboard-data.json`, `index.html` | `index.html` *(idempotent markers)* | None | <1s | $0 |
| **5. Privacy & QA Gate** | `scripts/4-verify-privacy-and-data.mjs` | `data/*.json`, `index.html` | Exit `0` (12 checks pass, incl. exact 29/29 pre-render parity; also gates `.github/workflows/pages.yml`) or non-zero | None | <1s | $0 |

### Option A — Recompute, Pre-Render & Verify Offline (~2 seconds, `$0`, No API Keys)

Rebuilds `data/dashboard-data.json`, re-renders `index.html` from the committed anonymized raw JSONs + Gemini tag cache, runs all 12 privacy/reconciliation checks, and previews locally:

```bash
node scripts/3-compute-delhi-ncr.mjs
node scripts/5-prerender-html.mjs
node scripts/4-verify-privacy-and-data.mjs
python3 -m http.server 8092
# Open http://localhost:8092
```

### Option B — Full Live End-to-End Refresh (~10–12 minutes, `~$4.15` Apify Credit)

```bash
cp .env.example .env
# Populate APIFY_TOKENS, GOOGLE_PLACES_API_KEY, and GEMINI_API_KEY in .env

# Stage 1: Discover active stores & verify live Google Places IDs/ratings
node scripts/1-scrape-stores.mjs
node --env-file=.env scripts/2a-enrich-google-places.mjs

# Stage 2: Scrape uncapped 60-day reviews (Cashify 60 NCR stores + Grest 8 NCR peer stores)
SNAPSHOT_DATE=2026-12-18 DAYS_WINDOW=60 APIFY_MAX_REVIEWS=250 APIFY_CHUNK_SIZE=10 APIFY_CONCURRENCY=1 \
  node --env-file=.env scripts/2c-scrape-delhi-ncr-90d.mjs
node --env-file=.env scripts/2d-scrape-peers-delhi-ncr.mjs

# Stage 3–5: Tag complaints with Gemini, pre-render index.html, and audit zero-PII + reconciliation
node --env-file=.env scripts/3-compute-delhi-ncr.mjs
node scripts/5-prerender-html.mjs
node scripts/4-verify-privacy-and-data.mjs
```

---

## Repository Structure

```text
cashify-store-health-radar/
├── index.html                                # Pre-rendered static dashboard (fetches data/dashboard-data.json)
├── assets/
│   ├── styles.css                            # Clean executive analytics styles
│   └── app.js                                # Interactive filters, Chart.js views, and store evidence drawer
├── data/
│   ├── dashboard-data.json                   # Pre-computed static payload read by the live page (108 KB)
│   ├── stores-enriched-latest.json           # Verified store catalog input (zero phone PII)
│   ├── reviews-delhi-ncr-latest.json         # Anonymized raw 60d Cashify NCR reviews (4,325 rows, zero PII)
│   ├── peers-delhi-ncr-latest.json           # Anonymized raw 60d Grest NCR peer reviews (205 rows, zero PII)
│   └── llm-tags-cache.json                   # Cached Gemini AI multi-label complaint tags
├── scripts/                                  # 7-script, 5-stage rerunnable pipeline (Node 20+, zero deps)
├── .github/workflows/pages.yml               # GitHub Pages deploy gated by 4-verify-privacy-and-data.mjs
├── .env.example                              # Placeholder environment template (.env is gitignored)
├── LICENSE                                   # MIT License
└── README.md
```

## License

[MIT](./LICENSE) © 2026 Lakshay Papneja.
