#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders EVERY visible hero figure, KPI tile, Core Findings strip,
 * Peer & Format comparison cards, directional caveat, and initial Page 1 of the
 * store table directly into index.html so even before JSON loads (or with JS off),
 * the page renders completely with ZERO dashes or blank tables.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dashboard-data.json'), 'utf8'));
const m = dash.meta;
const s = dash.summary;
const p = dash.peer_benchmark;
const retailFmt = dash.format_breakdown.find((f) => f.format === 'Retail Store');
const kioskFmt = dash.format_breakdown.find((f) => f.format === 'Metro Kiosk');
const topTheme = dash.theme_breakdown[0];
const rd = s.review_depth || {};
const lp = s.low_sample_kiosks_pooled || {};
const themeMap = new Map(dash.themes.map((t) => [t.id, t.label]));

const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const delhiStores = dash.stores.filter((x) => x.city === 'Delhi');
const satStores = dash.stores.filter((x) => x.city !== 'Delhi');
const delhiRevs = delhiStores.reduce((a, x) => a + x.r90_count, 0);
const delhiLow = delhiStores.reduce((a, x) => a + x.low_star_count, 0);
const satRevs = satStores.reduce((a, x) => a + x.r90_count, 0);
const satLow = satStores.reduce((a, x) => a + x.low_star_count, 0);

const scopeHeadlineHtml =
  `Across <strong>All Delhi NCR (${m.total_stores} stores)</strong> (<strong>${fmtNum(m.total_90d_reviews)}</strong> uncapped reviews over 60 days), ` +
  `1–2★ complaint share is <strong class="mono">${s.true_low_star_share_90d.toFixed(1)}%</strong> (${fmtNum(s.low_star_count_90d)} complaints)` +
  (p ? ` — outperforming direct offline peer <strong>${esc(p.name)} (${p.low_star_share.toFixed(1)}%</strong> across ${p.store_count} NCR stores, n=${p.r60_reviews})` : '') +
  `, while <strong>Metro Kiosks (${kioskFmt.low_star_share.toFixed(1)}%)</strong> fail ` +
  `<strong class="mono text-danger">${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× more often</strong> than ` +
  `<strong>Retail Stores (${retailFmt.low_star_share.toFixed(1)}%)</strong>.`;

const scopePillsHtml = [
  `<button type="button" class="scope-pill active" data-scope="all">All Delhi NCR (${m.total_stores})<span class="pill-delta">${s.true_low_star_share_90d.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="retail">Retail Stores (${retailFmt.store_count})<span class="pill-delta">${retailFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="kiosk">Metro Kiosks (${kioskFmt.store_count})<span class="pill-delta">${kioskFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="delhi">Delhi Only (${delhiStores.length})<span class="pill-delta">${((delhiLow / delhiRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="satellites">NCR Satellites Pooled (${satStores.length})<span class="pill-delta">${((satLow / satRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
].join('');

const findingsStripHtml = `
    <div class="finding-pill-card">
      <div class="finding-title">Finding #1 · Metro Kiosks Fail ${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× More Often</div>
      <strong>${kioskFmt.store_count} Cashify Metro Kiosks</strong> post a <strong>${kioskFmt.low_star_share.toFixed(1)}%</strong> 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs. <strong>${retailFmt.low_star_share.toFixed(1)}%</strong> across ${retailFmt.store_count} Retail Stores — 14.6% of reviews generating <strong>31% of all 1–2★ complaints</strong> (pooled ${lp.low_star_share?.toFixed(1) || '12.2'}% across the ${lp.store_count || 12} lower-volume kiosks).
    </div>
    <div class="finding-pill-card finding-teal">
      <div class="finding-title">Finding #2 · Beats Direct Peer Grest (${s.true_low_star_share_90d.toFixed(1)}% vs ${p?.low_star_share?.toFixed(1) || '5.4'}%), Except at Kiosks</div>
      Over the exact same 60-day uncapped window in Delhi NCR, <strong>Cashify Retail (${retailFmt.low_star_share.toFixed(1)}%)</strong> runs at half the complaint rate of direct Buy/Sell/Repair peer <strong>Grest (${p?.retail_low_star_share?.toFixed(1) || '3.8'}% retail / ${p?.kiosk_low_star_share?.toFixed(1) || '8.1'}% kiosks)</strong> — yet Cashify’s Metro Kiosks (${kioskFmt.low_star_share.toFixed(1)}%, ${kioskFmt.mean_90d}★) drop right to Grest’s overall level (${p?.mean_60d || '4.77'}★).
    </div>
    <div class="finding-pill-card finding-warn">
      <div class="finding-title">Finding #3 · Verified Reply Strength (${s.low_star_reply_rate.toFixed(0)}% vs Grest’s ${p?.low_star_reply_rate?.toFixed(0) || '0'}%)</div>
      Cashify responds publicly to <strong>${s.low_star_reply_rate.toFixed(0)}% of 1–2★ complaints</strong> (Grest: <strong>${p?.low_star_reply_rate?.toFixed(0) || '0'}%</strong>). Because 1–2★ complaints average <strong>${rd.avg_len_lowstar} chars (${rd.length_ratio_low_vs_5}× longer than 5★)</strong>, fixing kiosk operations—not adding more reply templates—is the real lever.
    </div>
`;

const directionalNoteHtml =
  `<strong>Directional Store-Level Base:</strong> With <strong>${s.low_star_count_90d}</strong> total 1–2★ reviews across <strong>${m.total_stores}</strong> stores (average <strong>${s.avg_low_star_per_store} low-star reviews per store</strong>), individual store percentages and rankings below are <strong>directional operational leads</strong>. The statistically powered findings sit at the pooled Format split (<strong>Metro Kiosks 4.9% [31/632] vs. Retail 1.9% [69/3,693]</strong>) and direct Peer comparison (<strong>Cashify 2.3% [100/4,325] vs. Grest 5.4% [11/205]</strong>).`;

// Pre-render Format & Peer cards (Tab 2)
const formatCardsHtml = `
  <div class="format-card" style="border-left:4px solid #0d9488;">
    <div>
      <h3>Cashify Retail Stores (${retailFmt.store_count} NCR stores)</h3>
      <div class="card-sub">${fmtNum(retailFmt.r90_reviews)} uncapped 60d reviews · Top cause: <strong>${esc(retailFmt.top_theme_label)}</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${retailFmt.mean_90d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-strong">${retailFmt.low_star_share.toFixed(1)}%</strong> (${retailFmt.low_star_count}/${retailFmt.r90_reviews})</span>
      <span>Reply: <strong class="text-strong">${retailFmt.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
  <div class="format-card" style="border-left:4px solid #dc2626;">
    <div>
      <h3>Cashify Metro Kiosks (${kioskFmt.store_count} NCR kiosks)</h3>
      <div class="card-sub">${fmtNum(kioskFmt.r90_reviews)} uncapped 60d reviews · <strong>${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× higher 1–2★ share</strong> than Retail</div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${kioskFmt.mean_90d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-danger">${kioskFmt.low_star_share.toFixed(1)}%</strong> (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews})</span>
      <span>Reply: <strong class="text-strong">${kioskFmt.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
  ${p ? `<div class="format-card" style="border-left:4px solid #475569;background:#f8fafc;">
    <div>
      <h3>Direct Peer: Grest (${p.store_count} NCR stores · ${p.retail_store_count}R / ${p.kiosk_store_count}K)</h3>
      <div class="card-sub">${fmtNum(p.r60_reviews)} uncapped 60d reviews (same Oct 19 → Dec 18 window) · Retail ${p.retail_low_star_share.toFixed(1)}% vs Kiosks ${p.kiosk_low_star_share.toFixed(1)}%</div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${p.mean_60d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-danger">${p.low_star_share.toFixed(1)}%</strong> (${p.low_star_count}/${p.r60_reviews})</span>
      <span>Reply: <strong class="text-danger">${p.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>` : ''}
  <div class="sample-notice" style="margin:6px 0 0;background:#fff7ed;border-color:#fed7aa;color:#9a3412;">
    <strong>Pooled Low-Volume Kiosk Cohort:</strong> The ${lp.store_count} smaller Cashify Metro Kiosks with n &lt; 20 individual reviews are excluded from individual store callouts, but pooled together (<code>n = ${lp.reviews}</code>) they post <strong>${lp.low_star_share.toFixed(1)}% 1–2★ (${lp.low_star_count}/${lp.reviews})</strong>.
  </div>
`;

// Pre-render Page 1 (top 30 rows) of stores-tbody so zero blank table on first paint
const minFloor = m.falling_min_recent_reviews || 20;
const initialSorted = [...dash.stores].sort((a, b) => {
  const ae = a.r90_count >= minFloor ? 1 : 0;
  const be = b.r90_count >= minFloor ? 1 : 0;
  if (ae !== be) return be - ae;
  return b.low_star_share - a.low_star_share || b.r90_count - a.r90_count;
});
const storesTbodyHtml = initialSorted.slice(0, 30).map((st) => {
  const bandCell = st.r90_count < minFloor
    ? `<span class="pill pill-neutral">Low Sample (n=${st.r90_count})</span>`
    : `<div style="display:inline-flex;flex-direction:column;align-items:flex-end;gap:3px;"><span class="pill pill-${st.health_band}">${st.health_score.toFixed(1)} · ${st.health_band[0].toUpperCase() + st.health_band.slice(1)}</span><span class="conf-pill ${st.confidence === 'high' ? 'conf-high' : 'conf-moderate'}">${st.confidence === 'high' ? 'Directional · n≥40' : 'Directional · n=20–39'}</span></div>`;
  const themeHtml = st.top_theme ? `<span class="theme-pill">${esc(themeMap.get(st.top_theme) || st.top_theme)}</span>` : '<span class="delta-flat">None</span>';
  const qCount = (st.quotes || []).length;
  const replyTxt = st.low_star_reply_rate != null ? `${st.low_star_reply_rate.toFixed(0)}%` : 'N/A';
  return `<tr class="clickable-row" data-code="${esc(st.code)}">
    <td><div class="store-name">${esc(st.name)}</div><div class="store-meta"><span>${esc(st.city)}</span><span class="format-pill">${esc(st.store_format)}</span>${qCount > 0 ? `<span class="store-link">Inspect ${qCount} complaint${qCount > 1 ? 's' : ''} →</span>` : ''}</div></td>
    <td class="num">${bandCell}</td>
    <td class="num mono"><strong>${st.rating.toFixed(1)}★</strong><div style="font-size:11px;color:#64748b;">${fmtNum(st.review_count)} rev</div></td>
    <td class="num mono">${st.r90_mean != null ? st.r90_mean.toFixed(2) + '★' : 'N/A'}</td>
    <td class="num mono ${st.low_star_share >= 5 ? 'text-danger' : ''}"><strong>${st.r90_count > 0 ? st.low_star_share.toFixed(1) + '%' : 'N/A'}</strong><div style="font-size:11px;color:#64748b;">${st.low_star_count} of ${st.r90_count}</div></td>
    <td class="num mono">${replyTxt}</td>
    <td>${themeHtml}</td>
    <td class="num mono"><strong>${fmtNum(st.r90_count)}</strong></td>
  </tr>`;
}).join('\n');

const peerRatio = p && s.true_low_star_share_90d > 0 ? (p.low_star_share / s.true_low_star_share_90d).toFixed(1) : '2.3';

const replacements = {
  'pull-date': m.snapshot_date,
  'meta-stores': fmtNum(m.total_stores),
  'meta-reviews': fmtNum(m.total_90d_reviews),
  'count-stores': fmtNum(m.total_stores),
  'count-falling': fmtNum(dash.falling_fastest.length),
  'scope-headline': scopeHeadlineHtml,
  'scope-pills': scopePillsHtml,
  'kpi-peer-tag': `${peerRatio}× Cleaner`,
  'kpi-peer': `${s.true_low_star_share_90d.toFixed(1)}% vs ${p?.low_star_share?.toFixed(1) || '5.4'}%`,
  'kpi-peer-sub': `Cashify (60 stores) vs Grest (${p?.store_count || 8} NCR stores, n=${p?.r60_reviews || 205})`,
  'kpi-kiosk-tag': `${s.kiosk_vs_retail_low_star_ratio.toFixed(1)}× Higher`,
  'kpi-kiosk': `${kioskFmt.low_star_share.toFixed(1)}% vs ${retailFmt.low_star_share.toFixed(1)}%`,
  'kpi-kiosk-sub': `Metro Kiosks (${kioskFmt.store_count}) vs Retail (${retailFmt.store_count})`,
  'kpi-reply': `${s.low_star_reply_rate.toFixed(0)}% on 1–2★`,
  'kpi-reply-sub': `vs ${p?.low_star_reply_rate?.toFixed(0) || '0'}% at peer Grest · strong discipline`,
  'kpi-scope-tag': `${m.total_stores} Stores · 0 Capped`,
  'kpi-base': fmtNum(m.total_90d_reviews),
  'kpi-base-sub': `${fmtNum(s.low_star_count_90d)} low-star (${s.avg_low_star_per_store}/store avg · directional)`,
  'kpi-top-theme': esc(topTheme.label),
  'kpi-top-theme-sub': `${fmtNum(topTheme.count)} Gemini mentions (${topTheme.share_of_tagged.toFixed(1)}% of tagged)`,
  'findings-strip': findingsStripHtml,
  'llm-badge': m.llm_model ? `Keywords + ${m.llm_model}` : 'Keyword Rules',
  'directional-note': directionalNoteHtml,
  'stores-tbody': storesTbodyHtml,
  'pagination-info': `Showing 1–30 of ${m.total_stores} Delhi NCR stores (directional store-level base)`,
  'format-cards': formatCardsHtml,
  'falling-rule-note': `Strict floor: Requires n ≥ ${m.falling_min_recent_reviews} uncapped reviews in 60 days AND (1–2★ share ≥ 4.0% OR rating drop ≤ -0.15★). Individual store percentages are directional leads (avg ${s.avg_low_star_per_store} low-star/store across NCR). Zero 4★ or 5★ quotes shown.`,
  'footer-snapshot': `Delhi NCR 60d Uncapped Census (${m.cutoff_date} → ${m.snapshot_date}) · Cashify n=${fmtNum(m.total_90d_reviews)} vs Grest n=${fmtNum(p?.r60_reviews || 0)}`,
};

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let missingMarkers = [];
for (const [key, val] of Object.entries(replacements)) {
  const marker = `<!--PRERENDER:${key}-->`;
  if (html.includes(marker)) {
    html = html.replaceAll(marker, val);
  } else {
    missingMarkers.push(key);
  }
}

fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log(`[5-prerender-html] Pre-rendered ${Object.keys(replacements).length - missingMarkers.length}/${Object.keys(replacements).length} blocks directly into index.html (including 30 initial store rows & Grest peer cards).`);
if (missingMarkers.length) console.warn('  Missing markers (already replaced?):', missingMarkers);
