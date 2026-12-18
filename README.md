# Cashify Store Health & CX Radar — Pan-India 90-Day Audit

A static, zero-backend customer experience (CX) analytics dashboard tracking live lifetime Google ratings vs. chronological last-90-day Google Maps reviews across Cashify's pan-India offline retail stores and metro kiosks, tagged into 8 retail CX root causes with **Gemini AI** (`gemini-3.5-flash-lite`) + deterministic rules.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited (Manak Waste Management Pvt. Ltd.). Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored anywhere in this repository.

## Key Live Findings (Pulled Dec 18, 2026)

- **Verified Store Universe:** **272 operational Cashify stores & kiosks** across **108 cities and 22 states** (`205,234` lifetime Google Maps reviews), discovered from `cashify.in/offline-stores` + Cashify's official store sitemap and verified via Google Places API.
- **Last-90-Day Apify Newest-First Census (`2026-09-19` → `2026-12-18`):** **2,198 chronological newest-first reviews** scraped across **185 stores**, including **100% coverage of all 7 major Indian metro clusters** (`Delhi NCR 60/60`, `Bengaluru 23/23`, `Mumbai MMR 16/16`, `Kolkata 11/11`, `Chennai 9/9`, `Hyderabad 7/7`, `Pune 5/5`) plus 54 Tier-2/3 stores.
- **Finding #1 — Metro Kiosks Fail 2.8× More Often Than Retail Stores:** Across 27 Metro Kiosks, the last-90-day 1–2★ share is **8.4%** (`4.65★` avg) vs. **3.0%** (`4.84★` avg) across 244 full Retail Stores. Despite being <10% of stores, kiosks generate ~30% of all 1–2★ store complaints and **6 of India's Top 15 fastest-falling outlets** (led by *Ghatkopar Metro Mumbai* at `4.5★ → 2.75★` and *INA Metro Station Delhi* at `4.5★ → 3.83★`).
- **Finding #2 — Sharpest City & Store Pockets of Decay:** *Jaipur* dropped from `4.5★` lifetime → `4.28★` in 90d (`16.7%` 1–2★), *Kolkata* slid `4.8★ → 4.69★` (`6.1%` 1–2★), and **45 eligible stores** nationwide are actively trending below their lifetime Google rating.
- **Finding #3 — Top Gemini-Tagged Complaint Causes:** **Staff behaviour & attitude** (`57.4%` of tagged complaints), **Buyback price drop / re-quote** (`27.9%`), **Wait time / store hours / stockout** (`26.2%`), **Trust & transparency** (`24.6%`), **Refurbished device QC / defect** (`14.8%`), and **Repair quality / parts / delay** (`14.8%`).
- **Finding #4 — The 4.8★ Rating Illusion:** Recent 5★ reviews average **56 characters** (`40.2%` under 25 chars; `14.7%` blank), whereas 1–2★ complaints average **237 characters (4.2× longer)** — detailed operational signals masked by lifetime rating inertia and templated owner replies (`95.1%` replied on 1–2★, yet repeat complaints persist at the same stores).

## Dashboard Views

1. **All India Stores (`272`)** — Interactive Metro Scope Spotlight (switch instantly between *All India*, *Delhi NCR*, *Bengaluru*, *Mumbai MMR*, *Kolkata*, *Jaipur*, etc.), KPI strip, weekly 90-day 1–2★ trend chart, clickable Gemini complaint theme chart, sortable/filterable full store table, CSV export, and a **Slide-Over Store Evidence Drawer** showing anonymized verbatim 1–3★ reviews for any store.
2. **Metro & City Gaps** — Lifetime median vs. last-90-day mean grouped comparison across top metros, Retail Store vs. Metro Kiosk vs. Cashify Select format scorecard, and one-click drilldown.
3. **Falling Fastest** — Top 45 stores with the sharpest 90-day rating drops, paired with their primary Gemini-tagged cause and anonymized 1–3★ verbatim quotes.
4. **How to Fix CX (Playbook)** — Data-backed turnaround playbook linking live complaint counts and real customer quotes to concrete operational fixes (30-day Metro Kiosk sprint, QuoteLock pre-visit diagnostics, 32-point QC passport, transparent repair parts, and mystery-audit triggers).
5. **Methodology & Privacy** — Full collection, tagging, health-score formula, and automated zero-PII verification details.

## Re-Running the Pipeline Locally

Requires **Node.js 20+** (zero npm dependencies).

```bash
cp .env.example .env
# Add APIFY_TOKENS, GOOGLE_PLACES_API_KEY, and GEMINI_API_KEY to .env

node scripts/1-scrape-stores.mjs
node --env-file=.env scripts/2a-enrich-google-places.mjs
node --env-file=.env scripts/2b-scrape-apify-90d.mjs
node --env-file=.env scripts/3-tag-and-compute.mjs
node scripts/4-verify-privacy-and-data.mjs

# Preview locally
python3 -m http.server 8092
# Open http://localhost:8092
```
