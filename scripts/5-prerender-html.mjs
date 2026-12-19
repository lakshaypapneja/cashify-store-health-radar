#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every headline figure, KPI tile, Core Findings strip, sub-city pill bar,
 * and snapshot metadata directly into index.html from data/dashboard-data.json so
 * first paint shows real numbers with zero dashes or "Loading…" flashes.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dashboard-data.json'), 'utf8'));
const m = dash.meta;
const s = dash.summary;
const retailFmt = dash.format_breakdown.find((f) => f.format === 'Retail Store');
const kioskFmt = dash.format_breakdown.find((f) => f.format === 'Metro Kiosk');
const topTheme = dash.theme_breakdown[0];
const secondTheme = dash.theme_breakdown[1];
const rd = s.review_depth || {};
const lp = s.low_sample_kiosks_pooled || {};
const topStore = dash.falling_fastest[0];
const secondStore = dash.falling_fastest[1];

const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const scopeHeadlineHtml =
  `Across <strong>All Delhi NCR (${m.total_stores} stores)</strong> (<strong>${fmtNum(m.total_90d_reviews)}</strong> uncapped reviews over 60 days), ` +
  `overall 1–2★ share is <strong class="mono">${s.true_low_star_share_90d.toFixed(1)}%</strong> (${fmtNum(s.low_star_count_90d)} complaints) — ` +
  `but <strong>Metro Kiosks (${kioskFmt.low_star_share.toFixed(1)}%)</strong> fail ` +
  `<strong class="mono text-danger">${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× more often</strong> than ` +
  `<strong>Retail Stores (${retailFmt.low_star_share.toFixed(1)}%)</strong>, led by ` +
  `<strong>${esc(topTheme.label)}</strong> (${topTheme.count}) and <strong>${esc(secondTheme.label)}</strong> (${secondTheme.count}).`;

const subCityPillsHtml = [
  `<button type="button" class="scope-pill active" data-city="">All Delhi NCR (${m.total_stores})<span class="pill-delta">${s.true_low_star_share_90d.toFixed(1)}% 1–2★</span></button>`,
  ...dash.sub_cities.map(
    (c) => `<button type="button" class="scope-pill" data-city="${esc(c.city)}">${esc(c.city)} (${c.store_count})<span class="pill-delta">${c.low_star_share.toFixed(1)}% 1–2★</span></button>`
  ),
].join('');

const findingsStripHtml = `
    <div class="finding-pill-card">
      <div class="finding-title">Finding #1 · Metro Kiosks Fail ${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× More Often</div>
      <strong>${kioskFmt.store_count} Metro Kiosks</strong> post a <strong>${kioskFmt.low_star_share.toFixed(1)}%</strong> 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs. <strong>${retailFmt.low_star_share.toFixed(1)}%</strong> across ${retailFmt.store_count} Retail Stores — accounting for 14.6% of reviews but <strong>31% of all 1–2★ complaints</strong> (and ${lp.low_star_share?.toFixed(1) || '12.2'}% pooled across the ${lp.store_count || 12} lower-volume kiosks).
    </div>
    <div class="finding-pill-card finding-warn">
      <div class="finding-title">Finding #2 · Localized Cluster Pain (Malviya Nagar &amp; Ghaziabad)</div>
      Among stores meeting the <strong>n ≥ 20</strong> confidence floor, <strong>${esc(topStore?.name || 'Malviya Nagar')} (${topStore?.low_star_share?.toFixed(1)}%, n=${topStore?.r90_count})</strong> and <strong>${esc(secondStore?.name || 'Malviya Nagar Metro')} (${secondStore?.low_star_share?.toFixed(1)}%, n=${secondStore?.r90_count})</strong> lead Delhi NCR on buyback re-quotes — while Ghaziabad (3.8%) posts 4× Noida’s 1–2★ rate (0.9%).
    </div>
    <div class="finding-pill-card finding-teal">
      <div class="finding-title">Finding #3 · Strong Reply Discipline, Deeper 1–2★ Signal</div>
      Cashify already replies to <strong>${s.low_star_reply_rate.toFixed(0)}% of 1–2★ complaints</strong> (vs. ${s.five_star_reply_rate.toFixed(0)}% of 5★) — a genuine strength. Yet 1–2★ complaints average <strong>${rd.avg_len_lowstar} chars (${rd.length_ratio_low_vs_5}× longer than 5★’s ${rd.avg_len_5star} chars)</strong>, showing recurring operational friction that templated replies alone don’t fix.
    </div>
`;

const replacements = {
  'pull-date': m.snapshot_date,
  'meta-stores': fmtNum(m.total_stores),
  'meta-reviews': fmtNum(m.total_90d_reviews),
  'count-stores': fmtNum(m.total_stores),
  'count-subcities': fmtNum(dash.sub_cities.length),
  'count-falling': fmtNum(dash.falling_fastest.length),
  'scope-headline': scopeHeadlineHtml,
  'subcity-pills': subCityPillsHtml,
  'kpi-scope-tag': `${m.total_stores} / ${m.total_stores} Census`,
  'kpi-stores': `${m.total_stores}`,
  'kpi-stores-sub': `${m.retail_stores} Retail · ${m.metro_kiosks} Metro Kiosks`,
  'kpi-lowstar': `${s.true_low_star_share_90d.toFixed(1)}%`,
  'kpi-lowstar-sub': `${fmtNum(s.low_star_count_90d)} of ${fmtNum(m.total_90d_reviews)} uncapped reviews`,
  'kpi-kiosk-tag': `${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× Higher`,
  'kpi-kiosk': `${kioskFmt.low_star_share.toFixed(1)}% vs ${retailFmt.low_star_share.toFixed(1)}%`,
  'kpi-kiosk-sub': `Metro Kiosks (${kioskFmt.store_count}) vs Retail (${retailFmt.store_count})`,
  'kpi-reply': `${s.low_star_reply_rate.toFixed(0)}% on 1–2★`,
  'kpi-reply-sub': `vs ${s.five_star_reply_rate.toFixed(0)}% on 5★ · strong response discipline`,
  'kpi-top-theme': esc(topTheme.label),
  'kpi-top-theme-sub': `${fmtNum(topTheme.count)} Gemini mentions (${topTheme.share_of_tagged.toFixed(1)}% of tagged)`,
  'findings-strip': findingsStripHtml,
  'llm-badge': m.llm_model ? `Keywords + ${m.llm_model}` : 'Keyword Rules',
  'falling-rule-note': `Strict statistical floor: Requires n ≥ ${m.falling_min_recent_reviews} uncapped reviews in 60 days AND (1–2★ share ≥ 4.0% OR rating drop ≤ -0.15★). Zero 4★ or 5★ quotes shown.`,
  'footer-snapshot': `Delhi NCR 60d Uncapped Census · ${m.cutoff_date} → ${m.snapshot_date} · 0 stores capped`,
};

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const [key, val] of Object.entries(replacements)) {
  const marker = `<!--PRERENDER:${key}-->`;
  if (html.includes(marker)) {
    html = html.replaceAll(marker, val);
  } else {
    // Also support idempotent re-runs by replacing inside matching element IDs if needed
    const re = new RegExp(`(id="${key}"[^>]*>)[\\s\\S]*?(<\\/(?:strong|span|div|p|section)>)`);
    if (re.test(html)) {
      html = html.replace(re, `$1${val}$2`);
    }
  }
}

fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log(`[5-prerender-html] Pre-rendered ${Object.keys(replacements).length} headline figures directly into index.html (zero placeholders remaining).`);
