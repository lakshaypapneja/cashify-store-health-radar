# Cashify Store Health & CX Radar — Delhi NCR 60-Day Uncapped Census (vs. Direct Peer Grest)

A static, zero-backend customer experience (CX) analytics dashboard auditing **all 60 active Cashify stores and metro kiosks across Delhi NCR** (`4,325` uncapped reviews over `2026-10-19` → `2026-12-18`, `0` stores capped), benchmarked over the **exact same 60-day uncapped window** against direct offline Buy, Sell & Repair peer **Grest** (`8` Delhi NCR stores & metro kiosks, `205` reviews), with complaints classified via **Gemini AI** (`gemini-3.5-flash-lite`) + deterministic rules.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited or Grest. Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored anywhere in this repository.

## Key Verified Findings (`2026-10-19` → `2026-12-18`, Uncapped)

1. **Cashify Beats Direct Peer Grest (`2.3%` vs. `5.4%` 1–2★), Except at Metro Kiosks:**
   - **Cashify Total NCR (`60` stores, `n = 4,325`):** **`2.3%`** 1–2★ (`100` complaints), `4.89★` avg, **`85%`** owner reply rate on 1–2★.
   - **Direct Peer Grest (`8` NCR stores — 5 retail + 3 metro kiosks, incl. INA & Central Secretariat Metro, `n = 205`):** **`5.4%`** 1–2★ (`11` complaints), `4.77★` avg, **`0%`** owner reply rate on 1–2★ (`0/11`).
   - **Cashify Retail Stores (`38` stores, `n = 3,693`):** **`1.9%`** 1–2★ — half Grest Retail’s **`3.8%`** (`5/131`).
2. **Metro Kiosks Are a Structural Industry Weak Spot (`2.6×` Higher Failure Rate at Cashify, `2.1×` at Grest):**
   - **Cashify Metro Kiosks (`22` kiosks, `n = 632`):** **`4.9%`** 1–2★ (`31/632`, `4.77★` avg) — **14.6% of reviews generating 31% of all Cashify NCR complaints**, sliding down to Grest’s overall level. Even at Grest, Metro Kiosks (`8.1%`, `6/74`) fail `2.1×` more often than Retail (`3.8%`).
3. **Verified Strength on Reply Discipline (`85%` vs. Grest’s `0%`):**
   - Cashify replies to **85%** of 1–2★ complaints (vs. **91%** of 5★ praise) compared to **0%** at peer Grest — proving recurring kiosk friction is an operational execution issue, not review neglect.
4. **Statistical Honesty & Directional Guardrails:**
   - **Directional at store level:** `100` low-star reviews across `60` stores averages **`1.7` low-star reviews per store** — individual store percentages (including the `n ≥ 20` Watchlist led by *Malviya Nagar Retail* `7/45` and *Malviya Nagar Metro* `3/21`) are explicitly marked **directional operational leads**, while pooled Format & Peer splits carry the statistical weight.
   - **Small sub-cities marked:** Only Delhi (`39` stores, `2,748` reviews) is a large cluster; Noida (`7`), Gurugram (`7`), Ghaziabad (`4`), and Faridabad (`3`) are explicitly marked **Small Cluster · High Noise** (no Ghaziabad vs. Noida over-interpretation).
   - **Zero weekly cap artefact:** All 8 complete Monday–Sunday weeks span a steady `433–640` reviews/week (`1.48×` ratio).
   - **Fully pre-rendered HTML:** Header, 5 KPI tiles, Core Findings, Peer/Format cards, directional caveat, and all 30 rows of Page 1 are pre-rendered directly into `index.html` via `scripts/5-prerender-html.mjs` (zero dashes or blank tables before JSON loads).
