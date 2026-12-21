# Cashify Delhi NCR — Metro Kiosk CX Audit & 60-Day Store Census

An independent, zero-backend 60-day uncapped CX audit of Cashify’s Delhi NCR offline store network (**59 of 60** operational stores with reviews in the window; `4,325` uncapped reviews; `0` stores capped), with a directional like-for-like benchmark against **Grest** (`8` Delhi NCR stores, `205` reviews over the exact same `2026-10-19` → `2026-12-18` window) and multi-label **Gemini AI** (`gemini-3.5-flash-lite`) complaint classification.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited or Grest. Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored.

## Core Thesis: The Stores Respond — The Metro Kiosks Are Where the Operational Habit Breaks

1. **Metro Kiosks Fail 2.58× More Often Than Retail Stores (Low-Sample Kiosks: 6.4×):**
   - **Cashify Metro Kiosks (`22` kiosks, `n = 632`):** **`4.9%`** 1–2★ (`31/632`) vs. **Cashify Retail Stores (`38` stores, `n = 3,693`):** **`1.9%`** (`69/3,693`) — 14.6% of reviews generating **31% of all NCR 1–2★ complaints**.
   - **12 Pooled Low-Sample Metro Kiosks (`n < 20` individually, `n = 115` pooled):** **`12.2%`** 1–2★ (`14/115` — **6.4× Retail**).
2. **Standout Differentiator — Verified Reply Discipline (`85.0%` / `90.7%` vs. Grest’s `0.0%` / `12.1%`):**
   - Over the exact same 60-day uncapped window, Cashify replies publicly to **85.0%** of 1–2★ complaints (`85/100`) and **90.7%** of 5★ reviews (`3,754/4,138`), compared to **0.0%** (`0/11`) and **12.1%** (`23/190`) at directional peer **Grest (`n = 205`, 8 NCR stores)**. Because Cashify’s reply habit is already best-in-class, the kiosk gap is purely an in-kiosk operational fix — not customer-care neglect.
3. **Exact Theme Tagging Reconciliation (Multi-Label, Denominator = `74`):**
   - `113` total 1–3★ reviews (`100` rated 1–2★ + `13` rated 3★) → `79` written reviews (≥15 chars, all sent to both keyword rules and Gemini) → **`74` unique tagged 1–3★ complaints** → **`127` multi-label theme tags** (`1.72` tags/review; shares over `n = 74` sum to `171.8%` because multi-issue reviews carry up to 3 tags).
   - Top causes: **Staff behaviour & attitude** (`40/74 = 54.1%`), **Trust & transparency** (`19/74 = 25.7%`), **Wait time / store hours / stockout** (`15/74 = 20.3%`), **Buyback price drop / re-quote** (`13/74 = 17.6%`), **Overpricing / hidden fees / payout** (`13/74 = 17.6%`).
4. **Statistical Guardrails:**
   - **59 of 60 active stores:** *Janakpuri West Metro* had `0` reviews in the 60-day window.
   - **Directional store-level base:** `100` low-star reviews across `60` stores (`1.7/store`) — individual store rows and the `n ≥ 20` Watchlist are explicitly marked directional leads.
   - **Small sub-cities marked:** Noida (`7`), Gurugram (`7`), Ghaziabad (`4`), and Faridabad (`3`) are badged *Small Cluster · High Noise*.
   - **Directional peer disclosure:** Grest (`n = 205` across 8 NCR stores) is labeled directional with both review counts in headings.
   - **Zero weekly artefact:** 8 complete Monday–Sunday weeks steady at `433–640` reviews/week (`1.48×` max/min ratio).
