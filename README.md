# Cashify Store Health & CX Radar — Delhi NCR 60-Day Uncapped Census

A static, zero-backend customer experience (CX) analytics dashboard auditing **all 60 active Cashify stores and metro kiosks across Delhi NCR** (Delhi, Noida, Gurugram, Ghaziabad, Faridabad) using **4,325 consecutive newest-first Google Maps reviews** scraped uncapped over 60 days (`2026-10-19` → `2026-12-18`, zero stores capped) and classified with **Gemini AI** (`gemini-3.5-flash-lite`) + deterministic rules.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited (Manak Waste Management Pvt. Ltd.). Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored anywhere in this repository.

## Key Verified Findings (60-Day Uncapped Census · `2026-10-19` → `2026-12-18`)

- **100% Delhi NCR Coverage (Zero Cap Artefact):** All **60 operational Cashify stores** (**38 Retail Stores** + **22 Metro Kiosks**) across 5 NCR sub-cities (`Delhi 39`, `Noida 7`, `Gurugram 7`, `Ghaziabad 4`, `Faridabad 3`), with **`4,325` uncapped reviews** (`0 / 60` stores hit the 250-review cap) and rock-steady weekly volume (`433–640` reviews/week across all 8 complete Monday–Sunday weeks, `1.48×` max/min ratio).
- **Finding #1 — Metro Kiosks Fail 2.6× More Often Than Retail Stores:** Across **22 Metro Kiosks (`n = 632`)**, 1–2★ share is **4.9%** (`31/632`) vs. **1.9%** (`69/3,693`) across **38 Retail Stores** — generating **31% of all Delhi NCR 1–2★ complaints** from just 14.6% of review volume. Pooled across the 12 smaller metro kiosks (`n < 20` individually, `n = 115` pooled), 1–2★ share rises to **12.2%**.
- **Finding #2 — Verified Strength on Owner Reply Discipline:** Cashify stores publicly respond to **85% of 1–2★ complaints** (`85/100`) vs. **91% of 5★ reviews** (`3,754/4,138`) — confirming recurring complaints at specific kiosks/stores are an operational fix, not review neglect.
- **Finding #3 — High-Confidence Priority Watchlist (`n ≥ 20` Floor):** Led by the **Malviya Nagar cluster** (*Malviya Nagar Retail* `15.6%` 1–2★ on `n=45`; *Malviya Nagar Metro* `14.3%` 1–2★ on `n=21`, both driven by buyback re-quotes), *Dwarka Sec 7* (`12.9%`, `n=31`), *Sec 14 Gurgaon* (`9.1%`, `n=44`), *Jail Road Delhi* (`8.8%`, `n=57`), and *Indirapuram Ghaziabad* (`5.9%`, `n=101`). Sub-city spread is 4× wider in Ghaziabad (`3.8%`) than Noida (`0.9%`).
- **Finding #4 — Top Gemini-Tagged Root Causes:** **Staff behaviour & attitude** (`40` mentions, `54.1%` of tagged), **Trust & transparency** (`19`, `25.7%`), **Wait time / store hours / stockout** (`15`, `20.3%`), **Buyback price drop / re-quote** (`13`, `17.6%`), **Overpricing / hidden fees / payout** (`13`, `17.6%`), **Refurbished device QC** (`12`, `16.2%`), and **Repair quality** (`9`, `12.2%`).

## Statistical Guardrails & Pre-Rendering

1. **Zero weekly cap artefact:** Weekly chart plots only the 8 complete Monday–Sunday weeks (`Oct 19` → `Dec 13`), excluding partial boundary days (`Dec 14–18`).
2. **Strict `n ≥ 20` store floor:** No store with `< 20` reviews is labeled Critical or placed on the Priority Watchlist; all 12 smaller kiosks are explicitly badged `Low Sample`.
3. **Multi-store formats only:** Compares strictly Retail Stores (`38`) vs. Metro Kiosks (`22`).
4. **Pre-rendered HTML:** `scripts/5-prerender-html.mjs` bakes all headline figures, KPIs, and findings directly into `index.html` so first paint renders zero dashes or `Loading…` placeholders.

## Re-Running Locally

```bash
cp .env.example .env
# Add APIFY_TOKENS, GOOGLE_PLACES_API_KEY, and GEMINI_API_KEY

node scripts/1-scrape-stores.mjs
node --env-file=.env scripts/2a-enrich-google-places.mjs
SNAPSHOT_DATE=2026-12-18 DAYS_WINDOW=60 APIFY_MAX_REVIEWS=250 APIFY_CHUNK_SIZE=10 APIFY_CONCURRENCY=1 node --env-file=.env scripts/2c-scrape-delhi-ncr-90d.mjs
node --env-file=.env scripts/3-compute-delhi-ncr.mjs
node scripts/5-prerender-html.mjs
node scripts/4-verify-privacy-and-data.mjs

python3 -m http.server 8092
```
