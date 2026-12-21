# Cashify Delhi NCR — Metro Kiosk CX Audit & 60-Day Store Census

An independent, zero-backend 60-day uncapped CX audit of Cashify’s Delhi NCR offline store network (**59 of 60** operational stores with reviews in the window; `4,325` uncapped reviews; `0` stores capped), with a directional like-for-like benchmark against **Grest** (`8` Delhi NCR stores, `205` reviews, `11` low-star complaints over the exact same `2026-10-19` → `2026-12-18` window) and multi-label **Gemini AI** (`gemini-3.5-flash-lite`) complaint classification.

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/cashify-store-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Cashify Limited or Grest. Zero reviewer names, user IDs, profile URLs, avatars, or store phone numbers are stored.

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
   - **No weekly low-star slope chart:** Weekly 1–2★ counts were only `18, 10, 14, 11, 11, 7, 17, 9` (too few events for a meaningful weekly trend line), so the page reports pooled 60-day figures instead.
   - **Watchlist floor stated plainly:** `n ≥ 20` reviews AND (`≥4.0%` 1–2★ share — as few as **1 complaint** at `n=20`, e.g., Neelam Chowk `1/20`, or 2 at `n=44` like Hauz Khas — OR a `≥0.15★` drop vs. lifetime). Built as a directional prompt-to-look list.
   - **Small sub-cities marked:** Noida (`7`), Gurugram (`7`), Ghaziabad (`4`), and Faridabad (`3`) are badged *Small Cluster · High Noise*.
